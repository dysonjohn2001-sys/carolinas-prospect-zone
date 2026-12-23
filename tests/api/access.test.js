import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWorld, startApi } from './harness.js';

/*
 * Who can see what. Two made-up families on one team, a second coach, a
 * signed-in stranger, a signed-out caller and a second team. The target is zero
 * cross-family reads or writes.
 */
describe('worker: access matrix', () => {
  let api, w;
  beforeAll(async () => {
    api = await startApi();
    w = await makeWorld(api);
    await api.call(w.docs(w.team, w.playerA, 'workouts', 'wa'), { method: 'PUT', token: w.owner, body: { data: { title: 'A only' } } });
    await api.call(w.docs(w.team, w.playerB, 'workouts', 'wb'), { method: 'PUT', token: w.owner, body: { data: { title: 'B only' } } });
    await api.sql(
      "insert into docs (team_id, player_id, coll, id, data, updated_at, updated_by) values (?1, ?2, 'workouts', 'wc', '{\"title\":\"C only\"}', '2026-01-01T00:00:00.000Z', 'user-other')",
      w.otherTeam,
      w.playerC,
    );
  });
  afterAll(() => api?.dispose());

  /* Every way of touching one player's documents, tried by one caller. */
  async function attempt(token, team, player) {
    const list = await api.call(w.docs(team, player, 'workouts'), { token });
    const put = await api.call(w.docs(team, player, 'goals', 'probe'), { method: 'PUT', token, body: { data: { by: 'probe' } } });
    const del = await api.call(w.docs(team, player, 'goals', 'probe'), { method: 'DELETE', token });
    return { list: list.status, put: put.status, del: del.status, titles: (list.json?.docs || []).map((d) => d.data.title) };
  }

  const ALLOWED = { list: 200, put: 200, del: 200 };
  const DENIED = { list: 403, put: 403, del: 403, titles: [] };
  const SIGNED_OUT = { list: 401, put: 401, del: 401, titles: [] };

  it('lets the head coach and a coach use every player on the team', async () => {
    for (const who of ['owner', 'coach']) {
      expect(await attempt(w[who], w.team, w.playerA), who).toEqual({ ...ALLOWED, titles: ['A only'] });
      expect(await attempt(w[who], w.team, w.playerB), who).toEqual({ ...ALLOWED, titles: ['B only'] });
    }
  });

  it('lets a parent use their own player and nobody else', async () => {
    expect(await attempt(w.parentA, w.team, w.playerA)).toEqual({ ...ALLOWED, titles: ['A only'] });
    expect(await attempt(w.parentA, w.team, w.playerB)).toEqual(DENIED);
    expect(await attempt(w.parentB, w.team, w.playerB)).toEqual({ ...ALLOWED, titles: ['B only'] });
    expect(await attempt(w.parentB, w.team, w.playerA)).toEqual(DENIED);
  });

  it('gives a signed-in stranger and a signed-out caller nothing', async () => {
    for (const p of [w.playerA, w.playerB]) {
      expect(await attempt(w.stranger, w.team, p)).toEqual(DENIED);
      expect(await attempt(undefined, w.team, p)).toEqual(SIGNED_OUT);
    }
  });

  it('keeps teams apart, however the address is put together', async () => {
    for (const who of ['owner', 'coach', 'parentA', 'stranger']) {
      /* The other team's player, under its own team and smuggled under ours. */
      expect(await attempt(w[who], w.otherTeam, w.playerC), who).toEqual(DENIED);
      expect(await attempt(w[who], w.team, w.playerC), who).toEqual(DENIED);
      /* Our player under the other team's address. */
      expect(await attempt(w[who], w.otherTeam, w.playerA), who).toEqual(DENIED);
    }
    const untouched = await api.sql("select data from docs where team_id = ?1 and player_id = ?2 and coll = 'workouts'", w.otherTeam, w.playerC);
    expect(untouched).toEqual([{ data: '{"title":"C only"}' }]);
    expect((await api.sql("select count(*) as n from docs where id = 'probe'"))[0].n).toBe(0);
  });

  it('answers the same for a team that does not exist as for one that does', async () => {
    const real = await api.call(w.docs(w.otherTeam, w.playerC, 'workouts'), { token: w.owner });
    const fake = await api.call(w.docs('no-such-team', 'no-such-player', 'workouts'), { token: w.owner });
    expect(fake.status).toBe(real.status);
    expect(fake.json).toEqual(real.json);
  });

  it('shows each adult only their own players in /v1/me', async () => {
    const names = async (token) => (await api.call('/v1/me', { token })).json.teams.flatMap((t) => t.players.map((p) => p.firstName)).sort();
    expect(await names(w.owner)).toEqual(['Avery', 'Blake']);
    expect(await names(w.coach)).toEqual(['Avery', 'Blake']);
    expect(await names(w.parentA)).toEqual(['Avery']);
    expect(await names(w.parentB)).toEqual(['Blake']);
    expect((await api.call('/v1/me', { token: w.stranger })).json.teams).toEqual([]);
    const roles = async (token) => (await api.call('/v1/me', { token })).json.teams.map((t) => t.role);
    expect(await roles(w.coach)).toEqual(['coach']);
    expect(await roles(w.parentA)).toEqual(['parent']);
  });

  it('removes access at once when a member is removed', async () => {
    const token = await api.signIn({ sub: 'g-temp', email: 'temp@example.test' });
    const inv = await api.call(`/v1/teams/${w.team}/invites`, { method: 'POST', token: w.owner, body: { role: 'coach' } });
    await api.call('/v1/invites/redeem', { method: 'POST', token, body: { code: inv.json.code } });
    expect((await api.call(w.docs(w.team, w.playerA, 'workouts'), { token })).status).toBe(200);
    await api.sql("delete from team_members where user_id = (select id from users where google_sub = 'g-temp')");
    expect((await api.call(w.docs(w.team, w.playerA, 'workouts'), { token })).status).toBe(403);
  });
});

describe('worker: invites', () => {
  let api, w;
  beforeAll(async () => {
    api = await startApi();
    w = await makeWorld(api);
  });
  afterAll(() => api?.dispose());

  const invite = (token, body, team = w.team) => api.call(`/v1/teams/${team}/invites`, { method: 'POST', token, body });
  const redeem = (token, code) => api.call('/v1/invites/redeem', { method: 'POST', token, body: { code } });

  it('lets only the head coach issue invites', async () => {
    for (const who of ['coach', 'parentA', 'stranger']) {
      expect((await invite(w[who], { role: 'coach' })).status, who).toBe(403);
    }
    expect((await invite(undefined, { role: 'coach' })).status).toBe(401);
    expect((await invite(w.owner, { role: 'coach' }, w.otherTeam)).status).toBe(403);
  });

  it('checks the role and the player on an invite', async () => {
    expect((await invite(w.owner, { role: 'head_coach' })).status).toBe(400);
    expect((await invite(w.owner, { role: 'owner' })).status).toBe(400);
    expect((await invite(w.owner, { role: 'parent' })).status).toBe(400);
    expect((await invite(w.owner, { role: 'parent', playerId: w.playerC })).status).toBe(400);
    expect((await invite(w.owner, { role: 'parent', playerId: 'nobody' })).status).toBe(400);
  });

  it('stores only a hash of the code and lets it be used once', async () => {
    const made = await invite(w.owner, { role: 'parent', playerId: w.playerB });
    expect(made.status).toBe(200);
    expect(made.json.code).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    const stored = await api.sql('select code_hash from invites');
    expect(stored.every((r) => r.code_hash !== made.json.code && /^[0-9a-f]{64}$/.test(r.code_hash))).toBe(true);

    expect((await redeem(undefined, made.json.code)).status).toBe(401);
    const first = await api.signIn({ sub: 'g-new1', email: 'new1@example.test' });
    const ok = await redeem(first, made.json.code);
    expect(ok.status).toBe(200);
    expect(ok.json.teams[0].role).toBe('parent');
    expect(ok.json.teams[0].players.map((p) => p.firstName)).toEqual(['Blake']);

    const second = await api.signIn({ sub: 'g-new2', email: 'new2@example.test' });
    expect((await redeem(second, made.json.code)).status).toBe(400);
    expect((await api.call('/v1/me', { token: second })).json.teams).toEqual([]);
  });

  it('refuses an expired or made-up code', async () => {
    const made = await invite(w.owner, { role: 'coach' });
    await api.sql("update invites set expires_at = '2000-01-01T00:00:00.000Z' where used_by is null");
    const late = await api.signIn({ sub: 'g-late', email: 'late@example.test' });
    expect((await redeem(late, made.json.code)).status).toBe(400);
    expect((await redeem(late, 'made-up-code-made-up-code')).status).toBe(400);
    expect((await redeem(late, 12345)).status).toBe(400);
    expect((await api.call('/v1/me', { token: late })).json.teams).toEqual([]);
  });

  it('never lowers the role someone already has', async () => {
    const made = await invite(w.owner, { role: 'parent', playerId: w.playerB });
    const r = await redeem(w.coach, made.json.code);
    expect(r.status).toBe(200);
    expect(r.json.teams[0].role).toBe('coach');
    const own = await redeem(w.owner, (await invite(w.owner, { role: 'coach' })).json.code);
    expect(own.json.teams[0].role).toBe('head_coach');
  });
});

describe('worker: documents', () => {
  let api, w;
  beforeAll(async () => {
    api = await startApi();
    w = await makeWorld(api);
  });
  afterAll(() => api?.dispose());

  const url = (coll, id) => w.docs(w.team, w.playerA, coll, id);

  it('stores, replaces, lists and deletes a document', async () => {
    const put = await api.call(url('drills', 'd1'), { method: 'PUT', token: w.parentA, body: { data: { name: 'Tee work', tags: ['hitting'], reps: 20 } } });
    expect(put.status).toBe(200);
    expect(put.json.updatedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    let list = await api.call(url('drills'), { token: w.coach });
    expect(list.json.docs).toEqual([{ id: 'd1', data: { name: 'Tee work', tags: ['hitting'], reps: 20 }, updatedAt: put.json.updatedAt }]);

    await api.call(url('drills', 'd1'), { method: 'PUT', token: w.coach, body: { data: { name: 'Front toss' } } });
    list = await api.call(url('drills'), { token: w.parentA });
    expect(list.json.docs.map((d) => d.data)).toEqual([{ name: 'Front toss' }]);

    expect((await api.call(url('drills', 'd1'), { method: 'DELETE', token: w.parentA })).status).toBe(200);
    expect((await api.call(url('drills', 'd1'), { method: 'DELETE', token: w.parentA })).status).toBe(200);
    expect((await api.call(url('drills'), { token: w.parentA })).json.docs).toEqual([]);
  });

  it('keeps collections and players apart', async () => {
    await api.call(url('goals', 'same'), { method: 'PUT', token: w.owner, body: { data: { in: 'goals A' } } });
    await api.call(url('videos', 'same'), { method: 'PUT', token: w.owner, body: { data: { in: 'videos A' } } });
    await api.call(w.docs(w.team, w.playerB, 'goals', 'same'), { method: 'PUT', token: w.owner, body: { data: { in: 'goals B' } } });
    const get = async (p, coll) => (await api.call(w.docs(w.team, p, coll), { token: w.owner })).json.docs.map((d) => d.data.in);
    expect(await get(w.playerA, 'goals')).toEqual(['goals A']);
    expect(await get(w.playerA, 'videos')).toEqual(['videos A']);
    expect(await get(w.playerB, 'goals')).toEqual(['goals B']);
  });

  it('accepts the six collections and no other', async () => {
    for (const coll of ['workouts', 'drills', 'videos', 'goals', 'journal', 'meta']) {
      expect((await api.call(url(coll), { token: w.owner })).status, coll).toBe(200);
    }
    for (const coll of ['users', 'sessions', 'docs', 'Workouts', 'x']) {
      expect((await api.call(url(coll), { token: w.owner })).status, coll).toBe(404);
    }
  });

  it('checks ids and bodies', async () => {
    const put = (id, body) => api.call(url('goals', id), { method: 'PUT', token: w.owner, body });
    expect((await put('ok_id-1', { data: {} })).status).toBe(200);
    expect((await put('bad id', { data: {} })).status).toBe(404);
    expect((await put('x'.repeat(65), { data: {} })).status).toBe(404);
    for (const body of ['not json', {}, { data: [] }, { data: 'text' }, { data: null }, [1]]) {
      expect((await put('g1', body)).status, JSON.stringify(body)).toBe(400);
    }
    const big = await put('big', { data: { note: 'x'.repeat(600 * 1024) } });
    expect(big.status).toBe(413);
    expect((await api.sql("select count(*) as n from docs where id in ('g1', 'big')"))[0].n).toBe(0);
  });

  it('treats text as data, never as part of a query', async () => {
    const nasty = { title: "Robert'); drop table docs;--", html: '<img src=x onerror=alert(1)>', quote: '"' };
    expect((await api.call(url('goals', 'nasty'), { method: 'PUT', token: w.owner, body: { data: nasty } })).status).toBe(200);
    const back = (await api.call(url('goals'), { token: w.owner })).json.docs.find((d) => d.id === 'nasty');
    expect(back.data).toEqual(nasty);
  });

  it('records who saved a document', async () => {
    await api.call(url('meta', 'settings'), { method: 'PUT', token: w.parentA, body: { data: { weeklyTarget: 4 } } });
    const row = await api.sql("select u.email from docs d join users u on u.id = d.updated_by where d.coll = 'meta' and d.id = 'settings'");
    expect(row).toEqual([{ email: 'parent.a@example.test' }]);
  });
});
