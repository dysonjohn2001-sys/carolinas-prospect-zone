/*
 * The backend for the signed-in phone tests: the real Worker code and a local
 * database on port 8788, with the stand-in for Google from tests/api/harness.js.
 * A second port takes two test-only commands:
 *
 *   POST http://127.0.0.1:8789/reset   empty every table
 *   POST http://127.0.0.1:8789/world   make a team with two families and return a coach invite code
 *   POST http://127.0.0.1:8789/counts  how many documents the database holds, by collection
 *   POST http://127.0.0.1:8789/files   the stored files: kind, size and status
 *
 * Nothing here is part of the app or the deployed Worker.
 */
import http from 'node:http';
import { makeWorld, startApi } from '../api/harness.js';

const APP_URL = process.env.CPZ_TEAM_APP_URL || 'http://localhost:4174/';
const TABLES = ['play_links', 'file_parts', 'files', 'kept_values', 'docs', 'invites', 'guardians', 'players', 'team_members', 'teams', 'sessions', 'login_codes', 'auth_states', 'users'];

const api = await startApi({ appUrl: APP_URL, port: 8788 });

const control = http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/reset') {
      for (const t of TABLES) await api.sql(`delete from ${t}`);
      const bucket = await api.bucket();
      const keys = (await bucket.list()).objects.map((o) => o.key);
      if (keys.length) await bucket.delete(keys);
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      return;
    }
    if (req.method === 'POST' && req.url === '/world') {
      const w = await makeWorld(api);
      await api.call(w.docs(w.team, w.playerA, 'workouts', 'seeded'), {
        method: 'PUT',
        token: w.owner,
        body: { data: { title: 'Seeded by the head coach', date: '2026-01-05', status: 'planned', cats: ['hitting'], items: [], createdAt: '2026-01-05T12:00:00.000Z' } },
      });
      const invite = await api.call(`/v1/teams/${w.team}/invites`, { method: 'POST', token: w.owner, body: { role: 'coach' } });
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ invite: invite.json.code }));
      return;
    }
    if (req.method === 'POST' && req.url === '/files') {
      const rows = await api.sql('select kind, bytes, status, content_type as type, starred from files order by created_at, id');
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(rows));
      return;
    }
    if (req.method === 'POST' && req.url === '/counts') {
      const rows = await api.sql('select coll, count(*) as n from docs group by coll');
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(Object.fromEntries(rows.map((r) => [r.coll, r.n]))));
      return;
    }
    res.writeHead(404).end();
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' }).end(String(e?.stack || e));
  }
});
control.listen(8789, '127.0.0.1');

const stop = async () => {
  control.close();
  await api.dispose();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
console.log('Test backend on http://127.0.0.1:8788 for ' + APP_URL);
