import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limits, parseRange } from '../../api/src/files.js';
import { APP_URL, makeWorld, startApi } from './harness.js';

/*
 * The file routes, against the real Worker code with a local database and a
 * local bucket. Two made-up families, a coach, a stranger and a second team.
 */
const MIB = 1024 * 1024;
const PART = 10 * MIB;
const sha = (b) => createHash('sha256').update(b).digest('hex');
/* Bytes that are different in every part, so a part stored in the wrong place is noticed. */
function bytesOf(size, seed = 1) {
  const b = Buffer.alloc(size);
  for (let i = 0; i < size; i += 4096) b.writeUInt32LE((i * 2654435761 + seed) >>> 0, i);
  return b;
}

let api;
let w;
const base = (player = w.playerA, team = w.team) => `/v1/teams/${team}/players/${player}/files`;
const start = (token, body, player) => api.call(base(player), { method: 'POST', token, body });
const video = (bytes, kind = 'original') => ({ kind, bytes, contentType: 'video/mp4', name: 'swing.mp4' });

/* Upload a whole file the way the app does: start, each part, complete. */
async function upload(a, token, data, { kind = 'original', player, contentType = 'video/mp4', order } = {}) {
  const path = `/v1/teams/${w.team}/players/${player || w.playerA}/files`;
  const s = await a.call(path, { method: 'POST', token, body: { kind, bytes: data.length, contentType, name: 'clip.mp4' } });
  if (s.status !== 201) return s;
  const ns = order || Array.from({ length: s.json.parts }, (_, i) => i + 1);
  for (const n of ns) {
    const r = await a.call(`${path}/${s.json.id}/parts/${n}`, { method: 'PUT', token, raw: data.subarray((n - 1) * s.json.partBytes, n * s.json.partBytes) });
    if (r.status !== 200) throw new Error(`part ${n}: ${r.status} ${r.text}`);
  }
  const c = await a.call(`${path}/${s.json.id}/complete`, { method: 'POST', token });
  return { ...c, id: s.json.id, removed: s.json.removedOriginals };
}

const consentPath = (player = w.playerA, team = w.team) => `/v1/teams/${team}/players/${player}/consent`;
const agree = (a, world, token, player, video = true) => a.call(`/v1/teams/${world.team}/players/${player}/consent`, { method: 'PUT', token, body: { video } });

beforeAll(async () => {
  api = await startApi();
  w = await makeWorld(api);
});
afterAll(() => api.dispose());

describe('a guardian agrees before any video of a player is stored', () => {
  it('nothing can be uploaded until a parent or guardian of that player says yes', async () => {
    for (const token of [w.owner, w.coach, w.parentA]) {
      const r = await start(token, video(1000));
      expect(r.status).toBe(403);
      expect(r.json.error).toEqual({ code: 'consent_needed', message: 'A parent or guardian has to agree before video of this player is stored.' });
    }
    expect((await api.call(consentPath(), { token: w.coach })).json).toEqual({ video: null, canGive: false });
    expect((await api.call(consentPath(), { token: w.parentA })).json).toEqual({ video: null, canGive: true });
  });

  it('a coach cannot agree for someone else\'s child, and nobody outside the family can even ask', async () => {
    expect((await agree(api, w, w.coach, w.playerA)).json.error.code).toBe('guardian_only');
    expect((await agree(api, w, w.owner, w.playerB)).json.error.code).toBe('guardian_only');
    for (const token of [w.parentB, w.stranger]) {
      expect((await api.call(consentPath(), { token })).status).toBe(403);
      expect((await agree(api, w, token, w.playerA)).status).toBe(403);
    }
    expect((await api.call(consentPath())).status).toBe(401);
    expect((await agree(api, w, w.parentA, w.playerA, 'yes')).status).toBe(400);
    expect(await api.sql('select 1 from consents')).toEqual([]);
  });

  it('taking it back deletes that player\'s stored files and nobody else\'s', async () => {
    expect((await agree(api, w, w.parentA, w.playerA)).json).toMatchObject({ video: { givenAt: expect.any(String) }, canGive: true });
    expect((await agree(api, w, w.parentB, w.playerB)).status).toBe(200);
    const mine = await upload(api, w.parentA, bytesOf(4000, 21), { kind: 'playback' });
    const half = await start(w.coach, video(PART + 5));
    const theirs = await upload(api, w.parentB, bytesOf(4000, 22), { kind: 'playback', player: w.playerB });
    expect([mine.status, half.status, theirs.status]).toEqual([200, 201, 200]);

    expect((await agree(api, w, w.parentA, w.playerA, false)).json).toEqual({ video: null, canGive: true });
    expect((await api.call(base(), { token: w.owner })).json.files).toEqual([]);
    expect((await api.call(base(w.playerB), { token: w.parentB })).json.files.map((f) => f.id)).toEqual([theirs.id]);
    const keys = (await (await api.bucket()).list()).objects.map((o) => o.key);
    expect(keys.some((k) => k.includes(mine.id) || k.includes(half.json.id))).toBe(false);
    expect(keys.some((k) => k.includes(theirs.id))).toBe(true);
    expect((await start(w.parentA, video(1000))).json.error.code).toBe('consent_needed');

    /* Agree again for the tests that follow. The head coach is this player's guardian too. */
    expect((await agree(api, w, w.owner, w.playerA)).status).toBe(200);
    await api.call(`${base(w.playerB)}/${theirs.id}`, { method: 'DELETE', token: w.parentB });
  });
});

describe('starting an upload', () => {
  it('refuses 701 MB before a byte is sent, and takes 700 MB in 70 parts of 10 MiB', async () => {
    const over = await start(w.owner, video(701 * MIB));
    expect(over.status).toBe(413);
    expect(over.json.error.message).toBe('That file is 701 MB. The limit is 700 MB.');
    const ok = await start(w.owner, video(700 * MIB));
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ partBytes: PART, parts: 70, done: [] });
    expect((await api.call(`${base()}/${ok.json.id}`, { method: 'DELETE', token: w.owner })).status).toBe(200);
  });

  it('holds small kinds to 32 MB and each kind to its file types', async () => {
    expect((await start(w.owner, video(33 * MIB, 'playback'))).status).toBe(413);
    expect((await start(w.owner, { kind: 'poster', bytes: 1000, contentType: 'image/png' })).json.error.code).toBe('bad_type');
    expect((await start(w.owner, { kind: 'original', bytes: 1000, contentType: 'application/zip' })).json.error.code).toBe('bad_type');
    expect((await start(w.owner, { kind: 'original', bytes: 1000, contentType: 'text/html' })).status).toBe(400);
    expect((await start(w.owner, { kind: 'secret', bytes: 1000, contentType: 'video/mp4' })).status).toBe(400);
    for (const bytes of [0, -5, 1.5, '1000', null]) expect((await start(w.owner, { kind: 'photo', bytes, contentType: 'image/jpeg' })).status).toBe(400);
  });
});

describe('uploading in parts', () => {
  const data = bytesOf(2 * PART + 12345);
  let id;

  it('takes parts in any order, remembers which arrived, and refuses a part of the wrong size', async () => {
    const s = await start(w.parentA, video(data.length));
    id = s.json.id;
    expect(s.json.parts).toBe(3);
    const part = (n, raw) => api.call(`${base()}/${id}/parts/${n}`, { method: 'PUT', token: w.parentA, raw });
    expect((await part(3, data.subarray(2 * PART))).status).toBe(200);
    expect((await part(1, data.subarray(0, PART))).status).toBe(200);
    expect((await part(2, data.subarray(PART, PART + 100))).json.error.code).toBe('bad_part');
    expect((await part(3, data.subarray(0, 12346))).json.error.code).toBe('bad_part');
    expect((await part(4, data.subarray(0, 10))).status).toBe(404);
    expect((await part(0, data.subarray(0, 10))).status).toBe(404);

    /* A reload asks how far it got, then sends only what is missing. */
    const seen = await api.call(`${base()}/${id}`, { token: w.parentA });
    expect(seen.json).toMatchObject({ status: 'uploading', parts: 3, done: [1, 3] });
    expect((await api.call(`${base()}/${id}/complete`, { method: 'POST', token: w.parentA })).json.error.code).toBe('parts_missing');
    expect((await api.call(`${base()}/${id}/link`, { method: 'POST', token: w.parentA })).json.error.code).toBe('not_ready');
    expect((await part(1, data.subarray(0, PART))).status).toBe(200);
    expect((await part(2, data.subarray(PART, 2 * PART))).status).toBe(200);
  });

  it('finishes, keeps an original for 60 days, and plays back the same bytes', async () => {
    const done = await api.call(`${base()}/${id}/complete`, { method: 'POST', token: w.parentA });
    expect(done.json).toMatchObject({ id, status: 'ready', kind: 'original', bytes: data.length, starred: false });
    const days = (new Date(done.json.keepUntil) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(59.9);
    expect(days).toBeLessThan(60.1);
    expect((await api.call(`${base()}/${id}/complete`, { method: 'POST', token: w.parentA })).status).toBe(200);
    /* A small body: a refusal that comes before a large body is read can cut the test's own connection. */
    expect((await api.call(`${base()}/${id}/parts/1`, { method: 'PUT', token: w.parentA, raw: data.subarray(0, 10) })).json.error.code).toBe('already_done');

    const link = await api.call(`${base()}/${id}/link`, { method: 'POST', token: w.coach });
    expect(link.status).toBe(200);
    const path = new URL(link.json.url).pathname;
    expect(path).toMatch(/^\/play\/[A-Za-z0-9_-]{40,}$/);
    expect((new Date(link.json.expiresAt) - Date.now()) / 60_000).toBeGreaterThan(59);

    const whole = await api.call(path, { origin: new URL(APP_URL).origin });
    expect(whole.status).toBe(200);
    expect(whole.headers.get('content-type')).toBe('video/mp4');
    expect(whole.headers.get('accept-ranges')).toBe('bytes');
    expect(whole.headers.get('access-control-allow-origin')).toBe(new URL(APP_URL).origin);
    expect(sha(whole.bytes)).toBe(sha(data));

    const mid = await api.call(path, { headers: { range: `bytes=${PART - 5}-${PART + 4}` } });
    expect(mid.status).toBe(206);
    expect(mid.headers.get('content-range')).toBe(`bytes ${PART - 5}-${PART + 4}/${data.length}`);
    expect(mid.bytes.equals(data.subarray(PART - 5, PART + 5))).toBe(true);
    const tail = await api.call(path, { headers: { range: 'bytes=-100' } });
    expect(tail.bytes.equals(data.subarray(data.length - 100))).toBe(true);
    expect((await api.call(path, { headers: { range: `bytes=${data.length}-` } })).status).toBe(416);
  });

  it('a link stops working after an hour, and a made-up one never works', async () => {
    const link = await api.call(`${base()}/${id}/link`, { method: 'POST', token: w.owner });
    const path = new URL(link.json.url).pathname;
    expect((await api.call(path)).status).toBe(200);
    await api.sql("update play_links set expires_at = '2000-01-01T00:00:00.000Z'");
    expect((await api.call(path)).status).toBe(404);
    expect((await api.call('/play/' + 'a'.repeat(43))).status).toBe(404);
    expect((await api.call('/play/short')).status).toBe(404);
    /* The database holds a hash, never the token itself. */
    const token = path.split('/').pop();
    expect((await api.sql('select token_hash from play_links')).some((r) => r.token_hash === token)).toBe(false);
  });

  it('only the family and the coaches can reach a file', async () => {
    const other = `/v1/teams/${w.otherTeam}/players/${w.playerC}/files`;
    const tries = (token) =>
      Promise.all([
        api.call(base(), { token }),
        api.call(base(), { method: 'POST', token, body: video(1000) }),
        api.call(`${base()}/${id}`, { token }),
        api.call(`${base()}/${id}/parts/1`, { method: 'PUT', token, raw: Buffer.alloc(10) }),
        api.call(`${base()}/${id}/complete`, { method: 'POST', token }),
        api.call(`${base()}/${id}/link`, { method: 'POST', token }),
        api.call(`${base()}/${id}/star`, { method: 'PUT', token, body: { starred: true } }),
        api.call(`${base()}/${id}`, { method: 'DELETE', token }),
      ]);
    for (const token of [w.parentB, w.stranger]) expect((await tries(token)).map((r) => r.status)).toEqual(Array(8).fill(403));
    expect((await tries(undefined)).map((r) => r.status)).toEqual(Array(8).fill(401));
    /* Family A's file is not there under family B's player, even for B's own parent or a coach. */
    for (const token of [w.parentB, w.coach]) expect((await api.call(`${base(w.playerB)}/${id}/link`, { method: 'POST', token })).status).toBe(404);
    /* Another team is out of reach in both directions. */
    expect((await api.call(other, { token: w.owner })).status).toBe(403);
    expect((await api.call(`${other}/${id}/link`, { method: 'POST', token: w.owner })).status).toBe(403);
    /* The file is still there and still whole. */
    expect((await api.call(`${base()}/${id}`, { token: w.parentA })).json.status).toBe('ready');
    /* The storage meter is for coaches. */
    expect((await api.call(`/v1/teams/${w.team}/storage`, { token: w.parentA })).status).toBe(403);
    expect((await api.call(`/v1/teams/${w.team}/storage`, { token: w.stranger })).status).toBe(403);
    expect((await api.call(`/v1/teams/${w.otherTeam}/storage`, { token: w.owner })).status).toBe(403);
    const meter = await api.call(`/v1/teams/${w.team}/storage`, { token: w.coach });
    expect(meter.json).toMatchObject({ usedBytes: data.length, originalsBytes: data.length, poolBytes: 8e9, originalsPoolBytes: 5e9, files: 1, level: 'ok' });
  });

  it('stars only full-size videos, five to a player', async () => {
    const star = (fid, starred, token = w.parentA) => api.call(`${base()}/${fid}/star`, { method: 'PUT', token, body: { starred } });
    expect((await star(id, true)).json.starred).toBe(true);
    expect((await star(id, true)).status).toBe(200);
    expect((await star(id, 'yes')).status).toBe(400);
    const small = await upload(api, w.parentA, bytesOf(5000), { kind: 'playback' });
    expect((await star(small.id, true)).status).toBe(400);
    for (let i = 0; i < 4; i++) {
      await api.sql("insert into files (id, team_id, player_id, kind, content_type, bytes, status, part_bytes, starred, created_by, created_at) select ?1, team_id, player_id, 'original', content_type, 1, 'ready', part_bytes, 1, created_by, created_at from files where id = ?2", 'made-up-' + i, id);
    }
    await api.sql("insert into files (id, team_id, player_id, kind, content_type, bytes, status, part_bytes, starred, created_by, created_at) select 'sixth', team_id, player_id, 'original', content_type, 1, 'ready', part_bytes, 0, created_by, created_at from files where id = ?1", id);
    const sixth = await star('sixth', true);
    expect(sixth.status).toBe(409);
    expect(sixth.json.error.message).toBe('A player can have 5 starred videos. Remove a star first.');
    expect((await star(id, false)).json.starred).toBe(false);
    expect((await star('sixth', true)).status).toBe(200);
    await api.sql("delete from files where id like 'made-up-%' or id = 'sixth'");
  });

  it('deleting removes the bytes, the row and its links; deleting mid-upload leaves nothing behind', async () => {
    const bucket = await api.bucket();
    const keys = async () => (await bucket.list()).objects.map((o) => o.key);
    expect((await keys()).some((k) => k.includes(id))).toBe(true);
    expect((await api.call(`${base()}/${id}`, { method: 'DELETE', token: w.coach })).status).toBe(200);
    expect((await keys()).some((k) => k.includes(id))).toBe(false);
    expect((await api.call(`${base()}/${id}`, { token: w.owner })).status).toBe(404);
    expect(await api.sql('select 1 from play_links')).toEqual([]);

    const half = await start(w.owner, video(PART + 10));
    await api.call(`${base()}/${half.json.id}/parts/1`, { method: 'PUT', token: w.owner, raw: bytesOf(PART) });
    expect((await api.call(`${base()}/${half.json.id}`, { method: 'DELETE', token: w.owner })).status).toBe(200);
    expect(await api.sql('select 1 from file_parts')).toEqual([]);
    expect((await api.call(`${base()}/${half.json.id}/complete`, { method: 'POST', token: w.owner })).status).toBe(404);
  });
});

describe('the shared storage pool', () => {
  /* A small pool: 25 MiB for full-size videos inside 40 MiB in all. */
  let small;
  let sw;
  const names = async () => (await small.call(`/v1/teams/${sw.team}/players/${sw.playerA}/files`, { token: sw.owner })).json.files.map((f) => f.id);
  beforeAll(async () => {
    small = await startApi({ env: { ORIGINALS_BYTES: String(25 * MIB), POOL_BYTES: String(40 * MIB) } });
    sw = await makeWorld(small);
    await agree(small, sw, sw.owner, sw.playerA);
  });
  afterAll(() => small.dispose());

  it('when full-size videos fill their share, the oldest unstarred one goes and its small copy stays', async () => {
    const up = (data, opts) => {
      const saved = w;
      w = sw;
      return upload(small, sw.owner, data, opts).finally(() => (w = saved));
    };
    const first = await up(bytesOf(11 * MIB, 1));
    const copy = await up(bytesOf(2 * MIB, 2), { kind: 'playback' });
    const second = await up(bytesOf(11 * MIB, 3));
    expect([first.removed, second.removed]).toEqual([0, 0]);
    const third = await up(bytesOf(11 * MIB, 4));
    expect(third.removed).toBe(1);
    expect(await names()).toEqual([copy.id, second.id, third.id]);
    const keys = (await (await small.bucket()).list()).objects.map((o) => o.key);
    expect(keys.some((k) => k.includes(first.id))).toBe(false);
    expect(keys.some((k) => k.includes(copy.id))).toBe(true);

    /* Starred videos are never removed to make room: the upload is refused in words instead. */
    for (const id of [second.id, third.id]) await small.call(`/v1/teams/${sw.team}/players/${sw.playerA}/files/${id}/star`, { method: 'PUT', token: sw.owner, body: { starred: true } });
    const refused = await small.call(`/v1/teams/${sw.team}/players/${sw.playerA}/files`, { method: 'POST', token: sw.owner, body: video(11 * MIB) });
    expect(refused.status).toBe(507);
    expect(refused.json.error.code).toBe('pool_full');
    expect(refused.json.error.message).toMatch(/Save the small copy only/);
    expect(await names()).toEqual([copy.id, second.id, third.id]);

    /* The small copy still fits; the whole pool has its own ceiling. */
    expect((await up(bytesOf(10 * MIB, 5), { kind: 'playback' })).status).toBe(200);
    const full = await small.call(`/v1/teams/${sw.team}/players/${sw.playerA}/files`, { method: 'POST', token: sw.owner, body: video(8 * MIB, 'playback') });
    expect(full.status).toBe(507);
    const meter = await small.call(`/v1/teams/${sw.team}/storage`, { token: sw.owner });
    expect(meter.json.level).toBe('filling');
    expect(meter.json.usedBytes).toBe(34 * MIB);
  });

  it('an upload still in flight holds its room, so two cannot both be promised the last space', async () => {
    await small.sql('delete from file_parts');
    await small.sql('delete from files');
    const a = await small.call(`/v1/teams/${sw.team}/players/${sw.playerA}/files`, { method: 'POST', token: sw.owner, body: video(20 * MIB) });
    expect(a.status).toBe(201);
    const b = await small.call(`/v1/teams/${sw.team}/players/${sw.playerA}/files`, { method: 'POST', token: sw.owner, body: video(20 * MIB) });
    expect(b.status).toBe(507);
  });
});

describe('never reaching the free 10 GB', () => {
  /* A small world: 40 MiB in all, 25 MiB of it for full-size videos, a lock at 45 MiB, 40 write operations a month, no grace for orphans. */
  let g;
  let gw;
  const gbase = () => `/v1/teams/${gw.team}/players/${gw.playerA}/files`;
  const gstart = (body) => g.call(gbase(), { method: 'POST', token: gw.owner, body });
  const meter = async () => (await g.call(`/v1/teams/${gw.team}/storage`, { token: gw.owner })).json;
  const month = () => 'ops_a:' + new Date().toISOString().slice(0, 7);
  beforeAll(async () => {
    g = await startApi({ env: { POOL_BYTES: String(40 * MIB), ORIGINALS_BYTES: String(25 * MIB), LOCK_BYTES: String(45 * MIB), OPS_A_LIMIT: '40', ORPHAN_GRACE_MS: '0' } });
    gw = await makeWorld(g);
    await agree(g, gw, gw.owner, gw.playerA);
  });
  afterAll(() => g.dispose());

  it('the real ceilings leave room under the free tier, counted in the same gigabytes Cloudflare bills in', () => {
    const lim = limits({});
    expect(lim.freeTier).toBe(10_000_000_000);
    expect([lim.pool, lim.originals, lim.lockAt]).toEqual([8_000_000_000, 5_000_000_000, 9_000_000_000]);
    expect(lim.originals).toBeLessThan(lim.pool);
    expect(lim.pool).toBeLessThan(lim.lockAt);
    expect(lim.lockAt).toBeLessThan(lim.freeTier);
    expect(lim.opsA).toBe(500_000);
    /* A typo in a variable cannot raise a ceiling to nothing. */
    expect(limits({ POOL_BYTES: 'lots', LOCK_BYTES: '-1', OPS_A_LIMIT: '0' })).toMatchObject({ pool: 8e9, lockAt: 9e9, opsA: 500_000 });
  });

  it('six uploads starting at the same moment cannot be promised more room than there is', async () => {
    const tries = await Promise.all(Array.from({ length: 6 }, () => gstart(video(10 * MIB, 'playback'))));
    const codes = tries.map((r) => r.status).sort();
    expect(codes).toEqual([201, 201, 201, 201, 507, 507]);
    expect((await g.sql('select coalesce(sum(bytes), 0) as n from files'))[0].n).toBe(40 * MIB);
    expect(tries.find((r) => r.status === 507).json.error.code).toBe('pool_full');
    for (const r of tries.filter((t) => t.status === 201)) await g.call(`${gbase()}/${r.json.id}`, { method: 'DELETE', token: gw.owner });

    /* The same for the full-size share: 25 MiB holds two of these, however many ask at once. */
    const originals = await Promise.all(Array.from({ length: 4 }, () => gstart(video(10 * MIB))));
    expect(originals.map((r) => r.status).sort()).toEqual([201, 201, 507, 507]);
    expect((await g.sql("select coalesce(sum(bytes), 0) as n from files where kind = 'original'"))[0].n).toBe(20 * MIB);
    for (const r of originals.filter((t) => t.status === 201)) await g.call(`${gbase()}/${r.json.id}`, { method: 'DELETE', token: gw.owner });
  });

  it('the nightly check measures the bucket itself, removes what nobody owns, and counts the backups', async () => {
    const bucket = await g.bucket();
    const real = await (async () => {
      const saved = w;
      w = gw;
      return upload(g, gw.owner, bytesOf(2 * MIB, 31), { kind: 'playback' }).finally(() => (w = saved));
    })();
    await bucket.put(`team/${gw.team}/player/${gw.playerA}/left-behind/original`, bytesOf(5 * MIB, 32));
    await bucket.put('backups/cpz-2000-01-01.json', bytesOf(3 * MIB, 33));
    await g.runTimer();
    const keys = (await bucket.list()).objects.map((o) => o.key);
    expect(keys.some((k) => k.includes('left-behind'))).toBe(false);
    expect(keys.some((k) => k.includes(real.id))).toBe(true);
    expect(keys).toContain('backups/cpz-2000-01-01.json');
    const m = await meter();
    expect(m.otherBytes).toBeGreaterThanOrEqual(3 * MIB);
    expect(m.otherBytes).toBeLessThan(4 * MIB);
    expect(m.bucketBytes).toBe(2 * MIB + m.otherBytes);
    expect(m.usedBytes).toBe(2 * MIB + m.otherBytes);
    expect(Date.now() - new Date(m.checkedAt)).toBeLessThan(60_000);
    expect(m).toMatchObject({ locked: false, freeTierBytes: 10e9, opsLimit: 40 });
    /* The backups take room from the pool: 2 + about 3 + 32 fits in 40, and 4 more does not. Without the backups counted it would. */
    const big = await gstart(video(32 * MIB, 'playback'));
    expect(big.status).toBe(201);
    expect((await gstart(video(4 * MIB, 'playback'))).json.error.code).toBe('pool_full');
    await g.call(`${gbase()}/${big.json.id}`, { method: 'DELETE', token: gw.owner });
  });

  it('if the bucket is ever found near its limit, uploads lock until it is not', async () => {
    const bucket = await g.bucket();
    await bucket.put('backups/zz-too-much.bin', bytesOf(46 * MIB, 34));
    await g.runTimer();
    expect((await meter()).locked).toBe(true);
    const refused = await gstart({ kind: 'poster', bytes: 1000, contentType: 'image/jpeg' });
    expect(refused.status).toBe(507);
    expect(refused.json.error.code).toBe('storage_locked');
    expect(refused.json.error.message).toMatch(/locked because it is close to its limit/);
    /* Playing and deleting still work while it is locked. */
    const id = (await g.call(gbase(), { token: gw.owner })).json.files[0].id;
    expect((await g.call(`${gbase()}/${id}/link`, { method: 'POST', token: gw.owner })).status).toBe(200);

    await bucket.delete('backups/zz-too-much.bin');
    await g.runTimer();
    expect((await meter()).locked).toBe(false);
    expect((await gstart({ kind: 'poster', bytes: 1000, contentType: 'image/jpeg' })).status).toBe(201);
  });

  it('a month of write operations has a ceiling too, and every one is counted', async () => {
    await g.sql('delete from file_parts');
    await g.sql('delete from files');
    await g.sql('delete from kept_values where name = ?1', month());
    const saved = w;
    w = gw;
    const one = await upload(g, gw.owner, bytesOf(4000, 41), { kind: 'playback' }).finally(() => (w = saved));
    expect(one.status).toBe(200);
    /* Start, one part, finish. */
    expect((await meter()).opsThisMonth).toBe(3);

    await g.sql('update kept_values set value = ?2 where name = ?1', month(), '38');
    const refused = await gstart(video(4000, 'playback'));
    expect(refused.status).toBe(429);
    expect(refused.json.error).toEqual({ code: 'ops_budget', message: "The team has reached this month's upload limit. Uploads open again on the 1st." });
    /* A new month starts from nothing. */
    await g.sql("update kept_values set name = 'ops_a:2000-01' where name = ?1", month());
    expect((await gstart(video(4000, 'playback'))).status).toBe(201);
  });
});

describe('the daily timer', () => {
  it('retires originals past 60 days but not starred ones, clears week-old unfinished uploads, and writes one backup a week', async () => {
    await api.sql('delete from file_parts');
    await api.sql('delete from files');
    const old = await upload(api, w.owner, bytesOf(3000, 7));
    const kept = await upload(api, w.owner, bytesOf(3000, 8));
    const copy = await upload(api, w.owner, bytesOf(3000, 9), { kind: 'playback' });
    const fresh = await upload(api, w.owner, bytesOf(3000, 10));
    await api.call(`${base()}/${kept.id}/star`, { method: 'PUT', token: w.owner, body: { starred: true } });
    await api.sql("update files set keep_until = '2000-01-01T00:00:00.000Z' where id in (?1, ?2)", old.id, kept.id);
    const stale = await start(w.owner, video(5000));
    const recent = await start(w.owner, video(5000));
    await api.sql("update files set created_at = '2000-01-01T00:00:00.000Z' where id = ?1", stale.json.id);
    await api.sql("insert into play_links (token_hash, file_id, expires_at) values ('gone', ?1, '2000-01-01T00:00:00.000Z')", copy.id);

    await api.runTimer();
    const left = (await api.call(base(), { token: w.owner })).json.files.map((f) => f.id).sort();
    expect(left).toEqual([kept.id, copy.id, fresh.id, recent.json.id].sort());
    expect(await api.sql("select 1 from play_links where token_hash = 'gone'")).toEqual([]);

    const bucket = await api.bucket();
    const backups = async () => (await bucket.list({ prefix: 'backups/' })).objects.map((o) => o.key);
    expect(await backups()).toHaveLength(1);
    const saved = JSON.parse(await (await bucket.get((await backups())[0])).text());
    expect(Object.keys(saved.tables).sort()).toEqual(['consents', 'docs', 'files', 'guardians', 'invites', 'players', 'team_members', 'teams', 'users']);
    expect(saved.tables.players.length).toBeGreaterThan(1);
    expect(JSON.stringify(saved)).not.toMatch(/token_hash|sessions/);
    const meter = await api.call(`/v1/teams/${w.team}/storage`, { token: w.owner });
    expect(Date.now() - new Date(meter.json.lastBackupAt)).toBeLessThan(60_000);

    /* The next day's run does not write another, and a backup is never offered as a playable file. */
    await api.runTimer();
    expect(await backups()).toHaveLength(1);
    expect((await api.call(base(), { token: w.owner })).json.files.some((f) => /backup/.test(f.id + f.name))).toBe(false);
  });
});

describe('parseRange', () => {
  it('reads the three forms and refuses the rest', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ offset: 0, length: 100 });
    expect(parseRange('bytes=900-', 1000)).toEqual({ offset: 900, length: 100 });
    expect(parseRange('bytes=-100', 1000)).toEqual({ offset: 900, length: 100 });
    expect(parseRange('bytes=0-5000', 1000)).toEqual({ offset: 0, length: 1000 });
    expect(parseRange('bytes=-5000', 1000)).toEqual({ offset: 0, length: 1000 });
    expect(parseRange('bytes=1000-', 1000)).toEqual({ unsatisfiable: true });
    expect(parseRange('bytes=5-2', 1000)).toEqual({ unsatisfiable: true });
    for (const h of [null, '', 'bytes=-', 'bytes=a-b', 'items=0-5', 'bytes=0-5,10-20', 'bytes=-0']) expect(parseRange(h, 1000)).toBeNull();
  });
});
