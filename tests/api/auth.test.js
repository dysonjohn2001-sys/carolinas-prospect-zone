import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_ORIGIN, APP_URL, CLIENT_ID, OWNER, startApi } from './harness.js';

/* Sign-in, sessions, first-time set-up and cross-origin rules of the Worker. */
describe('worker: sign-in and sessions', () => {
  let api;
  beforeAll(async () => {
    api = await startApi();
  });
  afterAll(() => api?.dispose());

  const someone = (n) => ({ sub: 'g-' + n, email: n + '@example.test', name: 'Person ' + n });

  it('answers a health check without signing in', async () => {
    const r = await api.call('/health');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true });
  });

  it('sends the browser to Google with the right request', async () => {
    const b = await api.begin();
    expect(b.start.status).toBe(302);
    const go = new URL(b.start.location);
    expect(go.origin + go.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(go.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(go.searchParams.get('redirect_uri')).toBe(API_ORIGIN + '/auth/google/callback');
    expect(go.searchParams.get('response_type')).toBe('code');
    expect(go.searchParams.get('scope')).toBe('openid email profile');
    expect(b.state).toMatch(/^[A-Za-z0-9_-]{40,}$/);
  });

  it('refuses to start for an address that is not the app', async () => {
    for (const returnUrl of ['https://evil.example/', APP_URL + 'extra', APP_URL.replace('http:', 'https:'), '']) {
      const b = await api.begin({ returnUrl });
      expect(b.start.status, returnUrl).toBe(400);
      expect(b.start.location).toBeNull();
    }
  });

  it('tells a person in plain words when sign-in is not set up', async () => {
    const bare = await startApi({ appUrl: '' });
    try {
      const r = await bare.call('/auth/google/start?challenge=' + bare.pair().challenge + '&return=' + encodeURIComponent(APP_URL));
      expect(r.status).toBe(500);
      expect(r.headers.get('content-type')).toContain('text/plain');
      expect(r.text).toBe('Sign-in is not set up yet.');
    } finally {
      await bare.dispose();
    }
  });

  it('refuses to start without a proper challenge', async () => {
    for (const challenge of ['', 'short', 'x'.repeat(42) + '!', 'x'.repeat(200)]) {
      const b = await api.begin({ challenge });
      expect(b.start.status, challenge).toBe(400);
    }
  });

  it('signs a person in and tells them who they are', async () => {
    const token = await api.signIn(someone('one'));
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    const me = await api.call('/v1/me', { token });
    expect(me.status).toBe(200);
    expect(me.json.user.email).toBe('one@example.test');
    expect(me.json.user.name).toBe('Person one');
    expect(me.json.teams).toEqual([]);
    expect(me.json.canSetup).toBe(false);
    expect(me.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps one user per Google account across sign-ins', async () => {
    await api.signIn(someone('twice'));
    await api.signIn({ ...someone('twice'), name: 'Renamed' });
    const rows = await api.sql("select name from users where google_sub = 'g-twice'");
    expect(rows).toEqual([{ name: 'Renamed' }]);
  });

  it('stores only a hash of the session token', async () => {
    const token = await api.signIn(someone('hash'));
    const rows = await api.sql('select token_hash from sessions');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(r.token_hash).not.toBe(token);
    }
  });

  it('rejects a callback with an unknown state, and a state used twice', async () => {
    const bad = await api.callback('not-a-real-state-not-a-real-state-not-a-real-state', someone('s1'));
    expect(bad.status).toBe(400);
    expect(bad.loginCode).toBeNull();

    const b = await api.begin();
    const first = await api.callback(b.state, someone('s2'));
    expect(first.status).toBe(302);
    expect(first.loginCode).toBeTruthy();
    const again = await api.callback(b.state, someone('s2'));
    expect(again.status).toBe(400);
  });

  it('rejects a state that has expired', async () => {
    const b = await api.begin();
    await api.sql("update auth_states set expires_at = '2000-01-01T00:00:00.000Z'");
    const cb = await api.callback(b.state, someone('late'));
    expect(cb.status).toBe(400);
  });

  it('returns to the app with an error, and no code, when Google says no', async () => {
    const b = await api.begin();
    const denied = await api.callback(b.state, null, { error: 'access_denied' });
    expect(denied.status).toBe(302);
    expect(denied.back.origin + denied.back.pathname).toBe(APP_URL);
    expect(denied.loginError).toBe('denied');
    expect(denied.loginCode).toBeNull();
  });

  it('does not sign in an unverified email, a token for another app, or an expired token', async () => {
    const cases = [
      { ...someone('unverified'), email_verified: false },
      { ...someone('wrongaud'), aud: 'someone-elses-client' },
      { ...someone('wrongiss'), iss: 'https://accounts.example.com' },
      { ...someone('expired'), exp: Math.floor(Date.now() / 1000) - 60 },
      { email: 'nosub@example.test' },
    ];
    for (const profile of cases) {
      const b = await api.begin();
      const cb = await api.callback(b.state, profile);
      expect(cb.status, JSON.stringify(profile)).toBe(302);
      expect(cb.loginError, JSON.stringify(profile)).toBe('failed');
      expect(cb.loginCode).toBeNull();
    }
    const made = await api.sql("select count(*) as n from users where email like '%unverified%' or email like '%wrongaud%' or email like '%nosub%'");
    expect(made[0].n).toBe(0);
  });

  it('needs the matching verifier to finish, and a code works once', async () => {
    const b = await api.begin();
    const cb = await api.callback(b.state, someone('v1'));
    const wrong = await api.call('/auth/exchange', { method: 'POST', body: { code: cb.loginCode, verifier: api.pair().verifier } });
    expect(wrong.status).toBe(400);
    /* A failed try uses the code up, so guessing gets one attempt. */
    const late = await api.call('/auth/exchange', { method: 'POST', body: { code: cb.loginCode, verifier: b.verifier } });
    expect(late.status).toBe(400);

    const b2 = await api.begin();
    const cb2 = await api.callback(b2.state, someone('v2'));
    const ok = await api.call('/auth/exchange', { method: 'POST', body: { code: cb2.loginCode, verifier: b2.verifier } });
    expect(ok.status).toBe(200);
    expect(ok.json.token).toBeTruthy();
    expect(new Date(ok.json.expiresAt).getTime()).toBeGreaterThan(Date.now() + 29 * 86400000);
    const reuse = await api.call('/auth/exchange', { method: 'POST', body: { code: cb2.loginCode, verifier: b2.verifier } });
    expect(reuse.status).toBe(400);
  });

  it('rejects an expired login code and malformed exchange bodies', async () => {
    const b = await api.begin();
    const cb = await api.callback(b.state, someone('slow'));
    await api.sql("update login_codes set expires_at = '2000-01-01T00:00:00.000Z'");
    const r = await api.call('/auth/exchange', { method: 'POST', body: { code: cb.loginCode, verifier: b.verifier } });
    expect(r.status).toBe(400);
    for (const body of ['not json', {}, { code: 5, verifier: [] }, []]) {
      const bad = await api.call('/auth/exchange', { method: 'POST', body });
      expect(bad.status).toBe(400);
    }
  });

  it('refuses requests without a valid session', async () => {
    expect((await api.call('/v1/me')).status).toBe(401);
    expect((await api.call('/v1/me', { token: 'made-up-token-made-up-token-made-up-token-123' })).status).toBe(401);
    expect((await api.call('/v1/me', { headers: { authorization: 'Basic abc' } })).status).toBe(401);
  });

  it('ends a session on sign-out and when it expires', async () => {
    const token = await api.signIn(someone('out'));
    expect((await api.call('/v1/me', { token })).status).toBe(200);
    expect((await api.call('/auth/signout', { method: 'POST', token })).status).toBe(200);
    expect((await api.call('/v1/me', { token })).status).toBe(401);

    const old = await api.signIn(someone('old'));
    await api.sql("update sessions set expires_at = '2000-01-01T00:00:00.000Z' where user_id = (select id from users where google_sub = 'g-old')");
    expect((await api.call('/v1/me', { token: old })).status).toBe(401);
  });

  it('answers the app origin across origins and nobody else', async () => {
    const appOrigin = new URL(APP_URL).origin;
    const ok = await api.call('/health', { origin: appOrigin });
    expect(ok.headers.get('access-control-allow-origin')).toBe(appOrigin);
    expect(ok.headers.get('vary')).toContain('Origin');
    const other = await api.call('/health', { origin: 'https://evil.example' });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();

    const pre = await api.call('/v1/me', { method: 'OPTIONS', origin: appOrigin, headers: { 'access-control-request-method': 'GET' } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-headers').toLowerCase()).toContain('authorization');
    expect(pre.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('answers unknown routes and wrong methods plainly', async () => {
    expect((await api.call('/nope')).status).toBe(404);
    expect((await api.call('/auth/exchange')).status).toBe(404);
    const token = await api.signIn(someone('route'));
    expect((await api.call('/v1/nope', { token })).status).toBe(404);
  });
});

describe('worker: first-time team set-up', () => {
  let api;
  beforeAll(async () => {
    api = await startApi();
  });
  afterAll(() => api?.dispose());

  const body = { teamName: 'Test Team', playerFirstName: 'Avery', playerLastInitial: 'a' };

  it('offers set-up to the owner account only, whatever the letter case', async () => {
    const other = await api.signIn({ sub: 'g-not-owner', email: 'someone.else@example.test' });
    expect((await api.call('/v1/me', { token: other })).json.canSetup).toBe(false);
    const refused = await api.call('/v1/setup', { method: 'POST', token: other, body });
    expect(refused.status).toBe(403);

    const owner = await api.signIn({ ...OWNER, email: OWNER.email.toUpperCase() });
    expect((await api.call('/v1/me', { token: owner })).json.canSetup).toBe(true);
    expect((await api.call('/v1/setup', { method: 'POST', body })).status).toBe(401);
  });

  it('checks what the owner types', async () => {
    const owner = await api.signIn(OWNER);
    for (const bad of [
      { ...body, teamName: '' },
      { ...body, teamName: 'x'.repeat(61) },
      { ...body, playerFirstName: ' ' },
      { ...body, playerLastInitial: 'AB' },
      { ...body, playerLastInitial: '7' },
    ]) {
      const r = await api.call('/v1/setup', { method: 'POST', token: owner, body: bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await api.sql('select count(*) as n from teams'))[0].n).toBe(0);
  });

  it('creates the team, the head coach and the first player once', async () => {
    const owner = await api.signIn(OWNER);
    const r = await api.call('/v1/setup', { method: 'POST', token: owner, body });
    expect(r.status).toBe(200);
    expect(r.json.canSetup).toBe(false);
    expect(r.json.teams).toHaveLength(1);
    const t = r.json.teams[0];
    expect(t.name).toBe('Test Team');
    expect(t.role).toBe('head_coach');
    expect(t.players).toEqual([{ id: t.players[0].id, firstName: 'Avery', lastInitial: 'A' }]);

    const again = await api.call('/v1/setup', { method: 'POST', token: owner, body });
    expect(again.status).toBe(409);
    expect((await api.sql('select count(*) as n from teams'))[0].n).toBe(1);
    expect((await api.call('/v1/me', { token: owner })).json.teams[0].id).toBe(t.id);
  });
});
