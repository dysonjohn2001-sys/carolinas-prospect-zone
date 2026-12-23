/* global URL, URLSearchParams, fetch, crypto, console, TextDecoder */
/*
 * Sign-in with Google, and sessions.
 *
 *   GET  /auth/google/start     the app sends a challenge; we send the browser to Google
 *   GET  /auth/google/callback  Google sends the browser back; we return to the app with a login code
 *   POST /auth/exchange         the app trades the code and its verifier for a session token
 *   POST /auth/signout          ends the session
 *
 * No cookies. Every secret value is stored as a SHA-256 hash and is single-use
 * or expires. A login code is useless without the verifier that only the tab
 * which started the sign-in holds.
 */
import { HttpError, fromB64url, json, later, now, page, randomToken, readJson, redirect, sameText, sha256B64url, sha256Hex } from './util.js';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const STATE_MS = 10 * 60 * 1000;
const CODE_MS = 2 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

/* A base64url SHA-256 is exactly 43 characters. */
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const BEARER = /^Bearer ([A-Za-z0-9_-]{20,200})$/;

/* The app addresses this Worker serves, as a comma-separated list. */
export const appUrls = (env) =>
  String(env.APP_URLS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function configured(env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !appUrls(env).length) {
    throw new HttpError(500, 'not_configured', 'Sign-in is not set up yet.');
  }
}

const callbackUrl = (request) => new URL(request.url).origin + '/auth/google/callback';

export async function start(request, env) {
  configured(env);
  const url = new URL(request.url);
  const challenge = url.searchParams.get('challenge') || '';
  const returnUrl = url.searchParams.get('return') || '';
  if (!CHALLENGE.test(challenge) || !appUrls(env).includes(returnUrl)) {
    throw new HttpError(400, 'bad_request', 'Sign-in could not start. Open the app and try again.');
  }
  const state = randomToken();
  await env.DB.batch([
    env.DB.prepare('delete from auth_states where expires_at < ?1').bind(now()),
    env.DB.prepare('insert into auth_states (state_hash, challenge, return_url, expires_at) values (?1, ?2, ?3, ?4)').bind(
      await sha256Hex(state),
      challenge,
      returnUrl,
      later(STATE_MS),
    ),
  ]);
  const go = new URL(GOOGLE_AUTH);
  go.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
  go.searchParams.set('redirect_uri', callbackUrl(request));
  go.searchParams.set('response_type', 'code');
  go.searchParams.set('scope', 'openid email profile');
  go.searchParams.set('state', state);
  go.searchParams.set('prompt', 'select_account');
  return redirect(go.href);
}

/*
 * Swap Google's code for an ID token and read who signed in. The token comes
 * straight from Google over TLS in answer to our client secret, so its claims
 * are checked here and its signature is not needed (OpenID Connect Core 3.1.3.7).
 */
async function googleProfile(request, env, code) {
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callbackUrl(request),
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new Error('token endpoint answered ' + res.status);
  const body = await res.json();
  const parts = String(body.id_token || '').split('.');
  if (parts.length !== 3) throw new Error('no id token');
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
  if (!GOOGLE_ISSUERS.includes(claims.iss)) throw new Error('wrong issuer');
  if (claims.aud !== env.GOOGLE_CLIENT_ID) throw new Error('wrong audience');
  if (!(Number(claims.exp) * 1000 > Date.now())) throw new Error('expired token');
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw new Error('email not verified');
  if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email) throw new Error('incomplete profile');
  return { sub: claims.sub, email: claims.email.toLowerCase().slice(0, 254), name: String(claims.name || '').slice(0, 100) };
}

export async function callback(request, env) {
  configured(env);
  const url = new URL(request.url);
  const state = url.searchParams.get('state') || '';
  /* Deleting as we read makes the state single-use. */
  const row = state
    ? await env.DB.prepare('delete from auth_states where state_hash = ?1 returning challenge, return_url, expires_at').bind(await sha256Hex(state)).first()
    : null;
  if (!row || row.expires_at < now()) return page(400, 'This sign-in link is no longer valid. Go back to the app and try again.');

  const back = (params) => redirect(row.return_url + '?' + new URLSearchParams(params));
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error') || !code) return back({ login_error: 'denied' });

  let profile;
  try {
    profile = await googleProfile(request, env, code);
  } catch (e) {
    console.log(JSON.stringify({ event: 'signin_failed', reason: String(e?.message || e) }));
    return back({ login_error: 'failed' });
  }

  const at = now();
  const user = await env.DB.prepare(
    `insert into users (id, google_sub, email, name, created_at, last_seen_at) values (?1, ?2, ?3, ?4, ?5, ?5)
     on conflict (google_sub) do update set email = excluded.email, name = excluded.name, last_seen_at = excluded.last_seen_at
     returning id`,
  )
    .bind(crypto.randomUUID(), profile.sub, profile.email, profile.name, at)
    .first();

  const loginCode = randomToken();
  await env.DB.batch([
    env.DB.prepare('delete from login_codes where expires_at < ?1').bind(at),
    env.DB.prepare('insert into login_codes (code_hash, user_id, challenge, expires_at) values (?1, ?2, ?3, ?4)').bind(
      await sha256Hex(loginCode),
      user.id,
      row.challenge,
      later(CODE_MS),
    ),
  ]);
  console.log(JSON.stringify({ event: 'signin', user: user.id }));
  return back({ login: loginCode });
}

export async function exchange(request, env) {
  const body = await readJson(request, 4096);
  const refuse = () => new HttpError(400, 'signin_failed', 'Sign-in did not finish. Please try again.');
  if (!body || typeof body.code !== 'string' || typeof body.verifier !== 'string' || body.code.length > 200 || body.verifier.length > 200) throw refuse();

  /* One try per code: it is deleted whether or not the verifier matches. */
  const row = await env.DB.prepare('delete from login_codes where code_hash = ?1 returning user_id, challenge, expires_at').bind(await sha256Hex(body.code)).first();
  if (!row || row.expires_at < now()) throw refuse();
  if (!(await sameText(await sha256B64url(body.verifier), row.challenge))) throw refuse();

  const token = randomToken();
  const expiresAt = later(SESSION_MS);
  await env.DB.batch([
    env.DB.prepare('delete from sessions where expires_at < ?1').bind(now()),
    env.DB.prepare('insert into sessions (token_hash, user_id, created_at, expires_at) values (?1, ?2, ?3, ?4)').bind(await sha256Hex(token), row.user_id, now(), expiresAt),
  ]);
  return json({ token, expiresAt });
}

/* The signed-in adult for this request, or a 401. Every /v1 route starts here. */
export async function requireUser(request, env) {
  const signedOut = () => new HttpError(401, 'signed_out', 'Please sign in again.');
  const m = BEARER.exec(request.headers.get('authorization') || '');
  if (!m) throw signedOut();
  const hash = await sha256Hex(m[1]);
  const user = await env.DB.prepare(
    'select u.id, u.email, u.name from sessions s join users u on u.id = s.user_id where s.token_hash = ?1 and s.expires_at > ?2',
  )
    .bind(hash, now())
    .first();
  if (!user) throw signedOut();
  return { ...user, sessionHash: hash };
}

export async function signout(request, env) {
  const user = await requireUser(request, env);
  await env.DB.prepare('delete from sessions where token_hash = ?1').bind(user.sessionHash).run();
  return json({ ok: true });
}
