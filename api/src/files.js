/* global Response, URL, console, crypto */
/*
 * Stored files: clips and photos in one private R2 bucket (binding FILES).
 *
 *   POST   /v1/teams/:team/players/:player/files              start an upload
 *   GET    /v1/teams/:team/players/:player/files              this player's files
 *   GET    /v1/teams/:team/players/:player/files/:id          how far an upload got
 *   PUT    /v1/teams/:team/players/:player/files/:id/parts/:n one part, as the request body
 *   POST   /v1/teams/:team/players/:player/files/:id/complete finish
 *   POST   /v1/teams/:team/players/:player/files/:id/link     a one-hour link for playing it
 *   PUT    /v1/teams/:team/players/:player/files/:id/star     keep an original from automatic removal
 *   DELETE /v1/teams/:team/players/:player/files/:id          remove it
 *   GET    /v1/teams/:team/players/:player/consent            has a guardian agreed to store video of this player?
 *   PUT    /v1/teams/:team/players/:player/consent            a guardian agrees, or takes it back (which deletes the files)
 *   GET    /v1/teams/:team/storage                            the storage meter (coaches)
 *   GET    /play/:token                                       the bytes, for a <video> or <img>
 *
 * Parts pass through this Worker into the bucket, so the browser never holds a
 * storage key and the bucket has no public address. Every route but /play
 * checks canUsePlayer(); /play checks the link's token, which only a caller
 * who passed that check could have been given.
 */
import { canUsePlayer } from './data.js';
import { HttpError, json, later, now, randomToken, readJson, sha256Hex } from './util.js';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;
const DAY = 24 * 60 * 60 * 1000;
const FILE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/* Every limit in one place. A test may pass smaller ones through the environment; production sets none. */
export function limits(env) {
  const n = (name, fallback) => {
    const v = Number(env[name]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  return {
    maxUpload: n('MAX_UPLOAD_BYTES', 700 * MIB),
    maxSmall: n('MAX_SMALL_BYTES', 32 * MIB),
    partBytes: n('PART_BYTES', 10 * MIB),
    pool: n('POOL_BYTES', 9 * GIB),
    originals: n('ORIGINALS_BYTES', 6 * GIB),
    originalDays: 60,
    stars: 5,
    linkMs: 60 * 60 * 1000,
    staleDays: 7,
    backupsKept: 8,
  };
}

const KINDS = {
  original: ['video/mp4', 'video/quicktime', 'video/webm'],
  playback: ['video/mp4', 'video/webm'],
  poster: ['image/jpeg'],
  photo: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
};

const bad = (message, code = 'bad_request') => new HttpError(400, code, message);
const notFound = () => new HttpError(404, 'not_found', 'Not found.');
const noAccess = () => new HttpError(403, 'forbidden', "You don't have access to that.");
const mb = (b) => Math.round(b / MIB) + ' MB';
const key = (f) => `team/${f.team_id}/player/${f.player_id}/${f.id}/${f.kind}`;
const partCount = (f) => Math.ceil(f.bytes / f.part_bytes);

function bucket(env) {
  if (!env.FILES) throw new HttpError(503, 'storage_off', "Video storage isn't turned on yet.");
  return env.FILES;
}

const shape = (f) => ({
  id: f.id,
  kind: f.kind,
  contentType: f.content_type,
  bytes: f.bytes,
  name: f.name,
  status: f.status,
  starred: !!f.starred,
  keepUntil: f.keep_until,
  createdAt: f.created_at,
});

async function fileRow(env, { teamId, playerId, id }) {
  if (!FILE_ID.test(id || '')) throw notFound();
  const f = await env.DB.prepare('select * from files where id = ?1 and team_id = ?2 and player_id = ?3').bind(id, teamId, playerId).first();
  if (!f) throw notFound();
  return f;
}

/* Remove a file's bytes and its row. An unfinished upload is aborted so its parts stop counting. */
async function removeFile(env, f) {
  const b = bucket(env);
  if (f.status === 'uploading' && f.upload_id) {
    try {
      await b.resumeMultipartUpload(key(f), f.upload_id).abort();
    } catch {
      /* already finished or already gone */
    }
  }
  await b.delete(key(f));
  await env.DB.batch([
    env.DB.prepare('delete from play_links where file_id = ?1').bind(f.id),
    env.DB.prepare('delete from file_parts where file_id = ?1').bind(f.id),
    env.DB.prepare('delete from files where id = ?1').bind(f.id),
  ]);
}

const sum = async (env, where) => (await env.DB.prepare(`select coalesce(sum(bytes), 0) as n from files where ${where}`).first()).n;

/*
 * Make room in the shared pool, or refuse. Originals share one part of the
 * pool; when it is full the oldest unstarred original goes first. Its playback
 * copy and its reviews stay. Returns how many originals were removed.
 */
async function makeRoom(env, kind, bytes) {
  const lim = limits(env);
  let removed = 0;
  if (kind === 'original') {
    for (;;) {
      if ((await sum(env, "kind = 'original'")) + bytes <= lim.originals) break;
      const oldest = await env.DB.prepare("select * from files where kind = 'original' and status = 'ready' and starred = 0 order by created_at, id limit 1").first();
      if (!oldest) {
        throw new HttpError(507, 'pool_full', 'Team storage for full-size videos is full and every one left is starred or still uploading. Save the small copy only, or remove a star.');
      }
      await removeFile(env, oldest);
      removed++;
      console.log(JSON.stringify({ event: 'original_removed_for_room', file: oldest.id }));
    }
  }
  if ((await sum(env, '1 = 1')) + bytes > lim.pool) {
    throw new HttpError(507, 'pool_full', 'Team storage is full. Delete some clips, then try again.');
  }
  return removed;
}

const hasConsent = async (env, playerId) => !!(await env.DB.prepare("select 1 from consents where player_id = ?1 and kind = 'video'").bind(playerId).first());

/*
 * A parent or guardian decides, per player, whether video of that player is
 * stored. Coaches can see the answer but cannot give it for someone else's
 * child. Taking it back deletes that player's stored files.
 */
export async function consent(request, env, user, scope) {
  if (!(await canUsePlayer(env, user, scope.teamId, scope.playerId))) throw noAccess();
  const guardian = !!(await env.DB.prepare('select 1 from guardians where player_id = ?1 and user_id = ?2').bind(scope.playerId, user.id).first());
  if (request.method === 'PUT') {
    const body = await readJson(request, 256);
    if (typeof body?.video !== 'boolean') throw bad('Say yes or no.');
    if (!guardian) throw new HttpError(403, 'guardian_only', "Only this player's parent or guardian can decide that.");
    if (body.video) {
      await env.DB.prepare("insert into consents (player_id, kind, given_by, given_at) values (?1, 'video', ?2, ?3) on conflict (player_id, kind) do nothing").bind(scope.playerId, user.id, now()).run();
    } else {
      await env.DB.prepare("delete from consents where player_id = ?1 and kind = 'video'").bind(scope.playerId).run();
      const rows = (await env.DB.prepare('select * from files where team_id = ?1 and player_id = ?2').bind(scope.teamId, scope.playerId).all()).results;
      for (const f of rows) await removeFile(env, f);
      console.log(JSON.stringify({ event: 'video_consent_withdrawn', files: rows.length }));
    }
  } else if (request.method !== 'GET') throw notFound();
  const row = await env.DB.prepare("select given_at from consents where player_id = ?1 and kind = 'video'").bind(scope.playerId).first();
  return json({ video: row ? { givenAt: row.given_at } : null, canGive: guardian });
}

async function start(request, env, user, scope) {
  const lim = limits(env);
  if (!(await hasConsent(env, scope.playerId))) {
    throw new HttpError(403, 'consent_needed', 'A parent or guardian has to agree before video of this player is stored.');
  }
  const body = await readJson(request, 4096);
  const kind = body?.kind;
  const type = typeof body?.contentType === 'string' ? body.contentType.toLowerCase().split(';')[0].trim() : '';
  const bytes = body?.bytes;
  if (!Object.hasOwn(KINDS, kind)) throw bad('Say what kind of file this is.');
  if (!KINDS[kind].includes(type)) throw bad(kind === 'original' ? 'Choose an MP4, MOV or WebM video.' : "That kind of file can't be stored here.", 'bad_type');
  if (!Number.isInteger(bytes) || bytes <= 0) throw bad('The file is empty.');
  const max = kind === 'original' ? lim.maxUpload : lim.maxSmall;
  if (bytes > max) throw new HttpError(413, 'too_large', `That file is ${mb(bytes)}. The limit is ${mb(max)}.`);
  const name = typeof body?.name === 'string' ? body.name.slice(0, 120) : '';

  const removed = await makeRoom(env, kind, bytes);
  const f = { id: crypto.randomUUID(), team_id: scope.teamId, player_id: scope.playerId, kind, bytes, part_bytes: lim.partBytes };
  const upload = await bucket(env).createMultipartUpload(key(f), { httpMetadata: { contentType: type } });
  await env.DB.prepare(
    `insert into files (id, team_id, player_id, kind, content_type, bytes, name, status, upload_id, part_bytes, created_by, created_at)
     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'uploading', ?8, ?9, ?10, ?11)`,
  )
    .bind(f.id, f.team_id, f.player_id, kind, type, bytes, name, upload.uploadId, lim.partBytes, user.id, now())
    .run();
  return json({ id: f.id, partBytes: lim.partBytes, parts: partCount(f), done: [], removedOriginals: removed }, 201);
}

async function progress(env, f) {
  const done = (await env.DB.prepare('select n from file_parts where file_id = ?1 order by n').bind(f.id).all()).results.map((r) => r.n);
  return json({ ...shape(f), partBytes: f.part_bytes, parts: partCount(f), done });
}

async function putPart(request, env, f, nText) {
  if (f.status !== 'uploading') throw new HttpError(409, 'already_done', 'That upload is already finished.');
  const n = Number(nText);
  const parts = partCount(f);
  if (!Number.isInteger(n) || n < 1 || n > parts) throw notFound();
  const expected = n < parts ? f.part_bytes : f.bytes - f.part_bytes * (parts - 1);
  const length = Number(request.headers.get('content-length'));
  if (length !== expected || !request.body) throw bad('That part is the wrong size.', 'bad_part');
  const part = await bucket(env).resumeMultipartUpload(key(f), f.upload_id).uploadPart(n, request.body);
  await env.DB.prepare('insert into file_parts (file_id, n, etag, bytes) values (?1, ?2, ?3, ?4) on conflict (file_id, n) do update set etag = excluded.etag, bytes = excluded.bytes')
    .bind(f.id, n, part.etag, expected)
    .run();
  return json({ ok: true, n });
}

async function complete(env, f) {
  if (f.status === 'ready') return json(shape(f));
  const rows = (await env.DB.prepare('select n, etag from file_parts where file_id = ?1 order by n').bind(f.id).all()).results;
  if (rows.length !== partCount(f)) throw new HttpError(409, 'parts_missing', 'Some of the file has not arrived yet.');
  const b = bucket(env);
  await b.resumeMultipartUpload(key(f), f.upload_id).complete(rows.map((r) => ({ partNumber: r.n, etag: r.etag })));
  const head = await b.head(key(f));
  if (!head || head.size !== f.bytes) {
    await removeFile(env, { ...f, status: 'ready' });
    throw bad('The file did not arrive whole. Please upload it again.', 'bad_size');
  }
  const at = now();
  const keepUntil = f.kind === 'original' ? later(limits(env).originalDays * DAY) : null;
  await env.DB.batch([
    env.DB.prepare("update files set status = 'ready', upload_id = null, ready_at = ?2, keep_until = ?3 where id = ?1").bind(f.id, at, keepUntil),
    env.DB.prepare('delete from file_parts where file_id = ?1').bind(f.id),
  ]);
  return json(shape({ ...f, status: 'ready', keep_until: keepUntil }));
}

async function link(request, env, f) {
  if (f.status !== 'ready') throw new HttpError(409, 'not_ready', 'That file is still uploading.');
  const token = randomToken();
  const expiresAt = later(limits(env).linkMs);
  await env.DB.prepare('insert into play_links (token_hash, file_id, expires_at) values (?1, ?2, ?3)').bind(await sha256Hex(token), f.id, expiresAt).run();
  return json({ url: new URL('/play/' + token, request.url).href, expiresAt, contentType: f.content_type });
}

async function star(request, env, f) {
  const body = await readJson(request, 256);
  if (typeof body?.starred !== 'boolean') throw bad('Say whether to star it.');
  if (f.kind !== 'original') throw bad('Only a full-size video can be starred.');
  if (body.starred && !f.starred) {
    const n = (await env.DB.prepare("select count(*) as n from files where player_id = ?1 and kind = 'original' and starred = 1").bind(f.player_id).first()).n;
    const max = limits(env).stars;
    if (n >= max) throw new HttpError(409, 'too_many_stars', `A player can have ${max} starred videos. Remove a star first.`);
  }
  await env.DB.prepare('update files set starred = ?2 where id = ?1').bind(f.id, body.starred ? 1 : 0).run();
  return json(shape({ ...f, starred: body.starred ? 1 : 0 }));
}

/* Everything under /v1/teams/:team/players/:player/files. `rest` is what follows "files". */
export async function files(request, env, user, scope, rest) {
  if (!(await canUsePlayer(env, user, scope.teamId, scope.playerId))) throw noAccess();
  const method = request.method;
  const [id, action, n, ...more] = rest;
  if (more.length) throw notFound();

  if (id === undefined) {
    if (method === 'POST') return start(request, env, user, scope);
    if (method === 'GET') {
      const rows = (await env.DB.prepare('select * from files where team_id = ?1 and player_id = ?2 order by created_at, id').bind(scope.teamId, scope.playerId).all()).results;
      return json({ files: rows.map(shape) });
    }
    throw notFound();
  }

  const f = await fileRow(env, { ...scope, id });
  if (action === undefined && method === 'GET') return progress(env, f);
  if (action === undefined && method === 'DELETE') {
    await removeFile(env, f);
    return json({ ok: true });
  }
  if (action === 'parts' && n !== undefined && method === 'PUT') return putPart(request, env, f, n);
  if (n !== undefined) throw notFound();
  if (action === 'complete' && method === 'POST') return complete(env, f);
  if (action === 'link' && method === 'POST') return link(request, env, f);
  if (action === 'star' && method === 'PUT') return star(request, env, f);
  throw notFound();
}

/* The storage meter. Coaches only: it is about the whole team's files. */
export async function storage(env, user, teamId) {
  const m = await env.DB.prepare('select role from team_members where team_id = ?1 and user_id = ?2').bind(teamId, user.id).first();
  if (!m || (m.role !== 'head_coach' && m.role !== 'coach')) throw noAccess();
  const lim = limits(env);
  const used = await sum(env, 'team_id is not null');
  const originals = await sum(env, "kind = 'original'");
  const count = (await env.DB.prepare("select count(*) as n from files where status = 'ready'").first()).n;
  const backup = await env.DB.prepare("select value from kept_values where name = 'last_backup_at'").first();
  const share = used / lim.pool;
  return json({
    usedBytes: used,
    poolBytes: lim.pool,
    originalsBytes: originals,
    originalsPoolBytes: lim.originals,
    files: count,
    level: share >= 0.9 ? 'nearly_full' : share >= 0.7 ? 'filling' : 'ok',
    lastBackupAt: backup ? backup.value : null,
  });
}

/* "bytes=0-99", "bytes=100-" or "bytes=-500" against a file of `size` bytes. Null when there is no usable range. */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let first;
  let last;
  if (m[1] === '') {
    const tail = Number(m[2]);
    if (!tail) return null;
    first = Math.max(0, size - tail);
    last = size - 1;
  } else {
    first = Number(m[1]);
    last = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (first > last || first >= size) return { unsatisfiable: true };
  return { offset: first, length: last - first + 1 };
}

/* GET /play/:token. No sign-in header: a <video> cannot send one. The token is the proof. */
export async function play(request, env, token) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token || '')) throw notFound();
  const row = await env.DB.prepare(
    `select f.* from play_links l join files f on f.id = l.file_id
      where l.token_hash = ?1 and l.expires_at > ?2 and f.status = 'ready'`,
  )
    .bind(await sha256Hex(token), now())
    .first();
  if (!row) throw notFound();
  const headers = {
    'content-type': row.content_type,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-disposition': 'inline',
  };
  const range = parseRange(request.headers.get('range'), row.bytes);
  if (range && range.unsatisfiable) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${row.bytes}` } });
  const object = await bucket(env).get(key(row), range ? { range } : undefined);
  if (!object) throw notFound();
  if (!range) return new Response(object.body, { status: 200, headers: { ...headers, 'content-length': String(row.bytes) } });
  return new Response(object.body, {
    status: 206,
    headers: { ...headers, 'content-length': String(range.length), 'content-range': `bytes ${range.offset}-${range.offset + range.length - 1}/${row.bytes}` },
  });
}

/* A copy of the team's records, written into the private bucket. Sign-in sessions and one-time values are left out. */
const BACKUP_TABLES = ['users', 'teams', 'team_members', 'players', 'guardians', 'consents', 'invites', 'docs', 'files'];
async function backup(env, at) {
  const out = { madeAt: at, tables: {} };
  for (const t of BACKUP_TABLES) out.tables[t] = (await env.DB.prepare(`select * from ${t}`).all()).results;
  const b = bucket(env);
  await b.put(`backups/cpz-${at.slice(0, 10)}.json`, JSON.stringify(out), { httpMetadata: { contentType: 'application/json' } });
  const all = (await b.list({ prefix: 'backups/' })).objects.map((o) => o.key).sort();
  const extra = all.slice(0, Math.max(0, all.length - limits(env).backupsKept));
  if (extra.length) await b.delete(extra);
  await env.DB.prepare("insert into kept_values (name, value, updated_at) values ('last_backup_at', ?1, ?1) on conflict (name) do update set value = excluded.value, updated_at = excluded.updated_at")
    .bind(at)
    .run();
}

/*
 * The daily job: retire originals past their 60 days (never a starred one),
 * clear uploads abandoned for a week, drop expired links and sign-in leftovers,
 * and write the weekly backup. Returns what it did, for the log and the tests.
 */
export async function housekeeping(env, at = now()) {
  const lim = limits(env);
  const done = { originals: 0, stale: 0, backup: false };
  if (!env.FILES) return done;
  const due = (await env.DB.prepare("select * from files where kind = 'original' and status = 'ready' and starred = 0 and keep_until < ?1").bind(at).all()).results;
  for (const f of due) {
    await removeFile(env, f);
    done.originals++;
  }
  const cutoff = new Date(new Date(at).getTime() - lim.staleDays * DAY).toISOString();
  const stale = (await env.DB.prepare("select * from files where status = 'uploading' and created_at < ?1").bind(cutoff).all()).results;
  for (const f of stale) {
    await removeFile(env, f);
    done.stale++;
  }
  await env.DB.batch([
    env.DB.prepare('delete from play_links where expires_at < ?1').bind(at),
    env.DB.prepare('delete from sessions where expires_at < ?1').bind(at),
    env.DB.prepare('delete from auth_states where expires_at < ?1').bind(at),
    env.DB.prepare('delete from login_codes where expires_at < ?1').bind(at),
  ]);
  const last = await env.DB.prepare("select value from kept_values where name = 'last_backup_at'").first();
  if (!last || new Date(at).getTime() - new Date(last.value).getTime() >= 6.5 * DAY) {
    await backup(env, at);
    done.backup = true;
  }
  console.log(JSON.stringify({ event: 'housekeeping', ...done }));
  return done;
}
