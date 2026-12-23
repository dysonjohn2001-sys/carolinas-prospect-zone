/*
 * Runs the real Worker code and a local D1 database inside Miniflare, with a
 * stand-in for Google's token endpoint. Nothing here leaves the machine.
 *
 *   const api = await startApi();
 *   const token = await api.signIn({ sub: 'g-1', email: 'a@example.test' });
 *   const r = await api.call('/v1/me', { token });   // { status, json, headers, location }
 */
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const APP_URL = 'http://app.test/';
export const API_ORIGIN = 'http://api.test';
export const CLIENT_ID = 'test-client-id';
export const CLIENT_SECRET = 'test-client-secret';
export const OWNER = { sub: 'g-owner', email: 'head.coach@example.test', name: 'Head Coach' };

const b64url = (v) => Buffer.from(v).toString('base64url');

/* The sign-in "code" a test hands to the callback is the Google profile itself. */
export const googleCode = (profile) => b64url(JSON.stringify(profile));

/* Stand-in for https://oauth2.googleapis.com/token. */
async function fakeGoogle(request) {
  const url = new URL(request.url);
  if (url.host !== 'oauth2.googleapis.com' || url.pathname !== '/token') {
    return new Response('unexpected outbound request: ' + url.href, { status: 599 });
  }
  const form = new URLSearchParams(await request.text());
  if (form.get('client_id') !== CLIENT_ID || form.get('client_secret') !== CLIENT_SECRET) {
    return Response.json({ error: 'invalid_client' }, { status: 401 });
  }
  if (form.get('grant_type') !== 'authorization_code' || !form.get('redirect_uri')?.endsWith('/auth/google/callback')) {
    return Response.json({ error: 'invalid_request' }, { status: 400 });
  }
  let profile;
  try {
    profile = JSON.parse(Buffer.from(form.get('code') || '', 'base64url').toString('utf8'));
  } catch {
    return Response.json({ error: 'invalid_grant' }, { status: 400 });
  }
  const claims = {
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
    email_verified: true,
    name: '',
    ...profile,
  };
  const idToken = [b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), b64url(JSON.stringify(claims)), 'signature'].join('.');
  return Response.json({ access_token: 'unused', id_token: idToken, token_type: 'Bearer', expires_in: 3600 });
}

export function migrationStatements() {
  const dir = path.join(root, 'api', 'migrations');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .flatMap((f) =>
      fs
        .readFileSync(path.join(dir, f), 'utf8')
        .replace(/^\s*--.*$/gm, '')
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
    );
}

export async function startApi({ appUrl = APP_URL, owner = OWNER.email, port, env = {} } = {}) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      /* The entry file first, then everything it imports. */
      modules: ['index.js', 'auth.js', 'data.js', 'files.js', 'util.js'].map((f) => ({ type: 'ESModule', path: path.join(root, 'api', 'src', f) })),
      modulesRoot: path.join(root, 'api', 'src'),
      compatibilityDate: '2026-12-01',
      d1Databases: { DB: 'cpz-test' },
      r2Buckets: { FILES: 'cpz-files-test' },
      bindings: {
        GOOGLE_CLIENT_ID: CLIENT_ID,
        GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
        OWNER_EMAIL: owner,
        APP_URLS: appUrl,
        /* Smaller file limits for a test, as strings like any other Worker variable. */
        ...env,
      },
      outboundService: fakeGoogle,
      ...(port ? { port, host: '127.0.0.1' } : {}),
    }),
  );
  const db = await mf.getD1Database('DB');
  for (const stmt of migrationStatements()) await db.prepare(stmt).run();

  async function call(pathname, { method = 'GET', token, body, origin, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (token) h.authorization = 'Bearer ' + token;
    if (origin) h.origin = origin;
    let payload;
    if (raw !== undefined) {
      /* Bytes, sent as they are: one part of an upload. */
      payload = raw;
      h['content-type'] ??= 'application/octet-stream';
    } else if (body !== undefined) {
      payload = typeof body === 'string' ? body : JSON.stringify(body);
      h['content-type'] ??= 'application/json';
    }
    const res = await mf.dispatchFetch(API_ORIGIN + pathname, { method, headers: h, body: payload, redirect: 'manual' });
    const bytes = Buffer.from(await res.arrayBuffer());
    const text = bytes.toString('utf8');
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON: a redirect or a plain page */
    }
    return { status: res.status, headers: res.headers, json, text, bytes, location: res.headers.get('location') };
  }

  /* The app's half of sign-in: a verifier it keeps, and the hash it sends. */
  function pair() {
    const verifier = b64url(randomBytes(32));
    return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) };
  }

  async function begin({ challenge, returnUrl = appUrl } = {}) {
    const p = pair();
    const q = new URLSearchParams({ challenge: challenge ?? p.challenge, return: returnUrl });
    const r = await call('/auth/google/start?' + q);
    const state = r.location ? new URL(r.location).searchParams.get('state') : null;
    return { ...p, start: r, state };
  }

  async function callback(state, profile, extra = {}) {
    const q = new URLSearchParams({ state: state ?? '', ...(profile ? { code: googleCode(profile) } : {}), ...extra });
    const r = await call('/auth/google/callback?' + q);
    const back = r.location ? new URL(r.location) : null;
    return { ...r, loginCode: back?.searchParams.get('login') ?? null, loginError: back?.searchParams.get('login_error') ?? null, back };
  }

  /* The whole flow, as a browser would do it. Returns the session token. */
  async function signIn(profile) {
    const b = await begin();
    const cb = await callback(b.state, profile);
    if (!cb.loginCode) throw new Error('sign-in did not return a login code: ' + cb.status + ' ' + (cb.location || cb.text));
    const ex = await call('/auth/exchange', { method: 'POST', body: { code: cb.loginCode, verifier: b.verifier } });
    if (ex.status !== 200) throw new Error('exchange failed: ' + ex.status + ' ' + ex.text);
    return ex.json.token;
  }

  async function sql(query, ...binds) {
    const r = await db.prepare(query).bind(...binds).all();
    return r.results;
  }

  /* Run the daily timer's job now, as if it were `at`. */
  async function runTimer() {
    const w = await mf.getWorker();
    return w.scheduled({ cron: '17 8 * * *' });
  }

  return { mf, db, runTimer, bucket: () => mf.getR2Bucket('FILES'), call, pair, begin, callback, signIn, sql, appUrl, dispose: () => mf.dispose() };
}

/*
 * One team with two families, a second coach and a stranger. Family A is the
 * head coach's own player; family B joins by invite.
 */
export async function makeWorld(api) {
  const owner = await api.signIn(OWNER);
  const setup = await api.call('/v1/setup', {
    method: 'POST',
    token: owner,
    body: { teamName: 'Test Team', playerFirstName: 'Avery', playerLastInitial: 'A' },
  });
  if (setup.status !== 200) throw new Error('set-up failed: ' + setup.text);
  const team = setup.json.teams[0].id;
  const playerA = setup.json.teams[0].players[0].id;
  const playerB = 'player-b';
  const now = new Date().toISOString();
  await api.sql('insert into players (id, team_id, first_name, last_initial, created_at) values (?1, ?2, ?3, ?4, ?5)', playerB, team, 'Blake', 'B', now);

  async function join(profile, invite) {
    const token = await api.signIn(profile);
    const made = await api.call(`/v1/teams/${team}/invites`, { method: 'POST', token: owner, body: invite });
    if (made.status !== 200) throw new Error('invite failed: ' + made.text);
    const used = await api.call('/v1/invites/redeem', { method: 'POST', token, body: { code: made.json.code } });
    if (used.status !== 200) throw new Error('redeem failed: ' + used.text);
    return token;
  }

  const coach = await join({ sub: 'g-coach', email: 'coach@example.test', name: 'Coach' }, { role: 'coach' });
  const parentA = await join({ sub: 'g-pa', email: 'parent.a@example.test', name: 'Parent A' }, { role: 'parent', playerId: playerA });
  const parentB = await join({ sub: 'g-pb', email: 'parent.b@example.test', name: 'Parent B' }, { role: 'parent', playerId: playerB });
  const stranger = await api.signIn({ sub: 'g-x', email: 'stranger@example.test', name: 'Stranger' });

  /* A second team the first one must never reach, made directly in the database. */
  const otherTeam = 'team-other';
  const playerC = 'player-c';
  await api.sql("insert into users (id, google_sub, email, name, created_at, last_seen_at) values ('user-other', 'g-other', 'other@example.test', '', ?1, ?1)", now);
  await api.sql("insert into teams (id, name, created_by, created_at) values (?1, 'Other Team', 'user-other', ?2)", otherTeam, now);
  await api.sql("insert into team_members (team_id, user_id, role, created_at) values (?1, 'user-other', 'head_coach', ?2)", otherTeam, now);
  await api.sql("insert into players (id, team_id, first_name, last_initial, created_at) values (?1, ?2, 'Casey', 'C', ?3)", playerC, otherTeam, now);

  const docs = (t, p, coll, id) => `/v1/teams/${t}/players/${p}/docs/${coll}${id ? '/' + id : ''}`;
  return { team, playerA, playerB, otherTeam, playerC, owner, coach, parentA, parentB, stranger, docs };
}
