/* global URL, Response, console */
/*
 * The backend: one Worker in front of one D1 database.
 *
 *   GET    /health
 *   GET    /auth/google/start, /auth/google/callback
 *   POST   /auth/exchange, /auth/signout
 *   GET    /v1/me
 *   POST   /v1/setup
 *   POST   /v1/teams/:team/invites
 *   POST   /v1/invites/redeem
 *   GET    /v1/teams/:team/players/:player/docs/:collection
 *   PUT    /v1/teams/:team/players/:player/docs/:collection/:id
 *   DELETE /v1/teams/:team/players/:player/docs/:collection/:id
 *
 * Everything under /v1 needs a signed-in adult. Nothing is kept between
 * requests in module variables.
 */
import { appUrls, callback, exchange, requireUser, signout, start } from './auth.js';
import { createInvite, documents, me, redeemInvite, setup } from './data.js';
import { HttpError, json, page } from './util.js';

/* Only the app's own origins may call across origins. No cookies, so no credentials. */
function corsHeaders(request, env) {
  const headers = { vary: 'Origin' };
  const origin = request.headers.get('origin');
  if (!origin) return headers;
  let allowed;
  try {
    allowed = appUrls(env).map((u) => new URL(u).origin);
  } catch {
    return headers;
  }
  if (!allowed.includes(origin)) return headers;
  return {
    ...headers,
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '600',
  };
}

async function v1(request, env, parts) {
  const user = await requireUser(request, env);
  const method = request.method;
  const [, a, b, c, d, e, f, g, ...rest] = parts;
  if (rest.length) throw new HttpError(404, 'not_found', 'Not found.');

  if (a === 'me' && b === undefined && method === 'GET') return json(await me(env, user));
  if (a === 'setup' && b === undefined && method === 'POST') return setup(request, env, user);
  if (a === 'invites' && b === 'redeem' && c === undefined && method === 'POST') return redeemInvite(request, env, user);
  if (a === 'teams' && b && c === 'invites' && d === undefined && method === 'POST') return createInvite(request, env, user, b);
  if (a === 'teams' && b && c === 'players' && d && e === 'docs' && f) {
    return documents(request, env, user, { teamId: b, playerId: d, coll: f, id: g });
  }
  throw new HttpError(404, 'not_found', 'Not found.');
}

async function route(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  if (path === '/health' && method === 'GET') return json({ ok: true });
  if (path === '/auth/google/start' && method === 'GET') return start(request, env);
  if (path === '/auth/google/callback' && method === 'GET') return callback(request, env);
  if (path === '/auth/exchange' && method === 'POST') return exchange(request, env);
  if (path === '/auth/signout' && method === 'POST') return signout(request, env);
  if (path.startsWith('/v1/')) {
    let parts;
    try {
      parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    } catch {
      throw new HttpError(404, 'not_found', 'Not found.');
    }
    return v1(request, env, parts);
  }
  throw new HttpError(404, 'not_found', 'Not found.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let response;
    try {
      response = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await route(request, env, url);
    } catch (e) {
      if (e instanceof HttpError && url.pathname.startsWith('/auth/google/')) {
        /* These two routes are opened by the browser itself, so a person reads the answer. */
        response = page(e.status, e.message);
      } else if (e instanceof HttpError) {
        response = json({ error: { code: e.code, message: e.message } }, e.status);
      } else {
        console.error(JSON.stringify({ event: 'error', path: url.pathname, message: String(e?.message || e) }));
        response = json({ error: { code: 'server_error', message: 'Something went wrong. Please try again.' } }, 500);
      }
    }
    const out = new Response(response.body, response);
    for (const [k, v] of Object.entries(corsHeaders(request, env))) out.headers.set(k, v);
    return out;
  },
};
