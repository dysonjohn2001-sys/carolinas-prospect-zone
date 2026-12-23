/* global crypto, console */
/*
 * Teams, invites and player documents.
 *
 * Who may see what is decided in one place, canUsePlayer(). Every document
 * route calls it, and a caller who is refused gets the same answer whether or
 * not the team or player exists.
 */
import { HttpError, json, later, now, randomToken, readJson, sha256Hex } from './util.js';

const COLLS = new Set(['workouts', 'drills', 'videos', 'goals', 'journal', 'meta']);
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_DOC_BYTES = 512 * 1024;
const INVITE_MS = 14 * 24 * 60 * 60 * 1000;
const RANK = { parent: 1, coach: 2, head_coach: 3 };

const noAccess = () => new HttpError(403, 'no_access', 'You do not have access to this.');
const notFound = () => new HttpError(404, 'not_found', 'Not found.');
const bad = (message) => new HttpError(400, 'bad_request', message);

/* The one account allowed to create the first team. Set as a Worker secret, never in source. */
const isOwner = (env, user) => {
  const owner = String(env.OWNER_EMAIL || '').trim().toLowerCase();
  return !!owner && user.email.toLowerCase() === owner;
};

const clean = (value, max) => {
  if (typeof value !== 'string') return '';
  const s = value.trim();
  return s.length >= 1 && s.length <= max ? s : '';
};

const roleOn = async (env, user, teamId) =>
  (await env.DB.prepare('select role from team_members where team_id = ?1 and user_id = ?2').bind(teamId, user.id).first())?.role || null;

/*
 * The access rule. A head coach or coach may use every player on their own
 * team. A parent may use only a player they are a guardian of. Nobody may use
 * a player through a team that player is not on.
 */
export async function canUsePlayer(env, user, teamId, playerId) {
  const row = await env.DB.prepare(
    `select m.role as role, p.id as player, g.user_id as guardian
       from team_members m
       left join players p on p.id = ?3 and p.team_id = m.team_id
       left join guardians g on g.player_id = p.id and g.user_id = m.user_id
      where m.team_id = ?2 and m.user_id = ?1`,
  )
    .bind(user.id, teamId, playerId)
    .first();
  if (!row || !row.player) return false;
  if (row.role === 'head_coach' || row.role === 'coach') return true;
  return row.role === 'parent' && !!row.guardian;
}

/* Who the caller is, their teams, and only the players they may use. */
export async function me(env, user) {
  const teams = (
    await env.DB.prepare('select t.id, t.name, m.role from team_members m join teams t on t.id = m.team_id where m.user_id = ?1 order by t.created_at, t.id').bind(user.id).all()
  ).results;
  const players = (
    await env.DB.prepare(
      `select p.id, p.team_id, p.first_name, p.last_initial
         from players p
         join team_members m on m.team_id = p.team_id and m.user_id = ?1
        where m.role in ('head_coach', 'coach')
           or exists (select 1 from guardians g where g.player_id = p.id and g.user_id = ?1)
        order by p.created_at, p.first_name, p.id`,
    )
      .bind(user.id)
      .all()
  ).results;
  let canSetup = false;
  if (!teams.length && isOwner(env, user)) {
    canSetup = (await env.DB.prepare('select count(*) as n from teams').first()).n === 0;
  }
  return {
    user: { id: user.id, email: user.email, name: user.name },
    canSetup,
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      role: t.role,
      players: players.filter((p) => p.team_id === t.id).map((p) => ({ id: p.id, firstName: p.first_name, lastInitial: p.last_initial })),
    })),
  };
}

/* First-time set-up: the owner account creates the team and its first player, once. */
export async function setup(request, env, user) {
  if (!isOwner(env, user)) throw noAccess();
  const body = await readJson(request, 4096);
  const teamName = clean(body?.teamName, 60);
  const firstName = clean(body?.playerFirstName, 30);
  const initial = typeof body?.playerLastInitial === 'string' ? body.playerLastInitial.trim().toUpperCase() : '';
  if (!teamName) throw bad('Give the team a name of 60 letters or fewer.');
  if (!firstName) throw bad("Add the player's first name.");
  if (!/^\p{L}?$/u.test(initial)) throw bad('The last initial is one letter.');
  if ((await env.DB.prepare('select count(*) as n from teams').first()).n > 0) {
    throw new HttpError(409, 'already_set_up', 'The team is already set up.');
  }
  const teamId = crypto.randomUUID();
  const playerId = crypto.randomUUID();
  const at = now();
  await env.DB.batch([
    env.DB.prepare('insert into teams (id, name, created_by, created_at) values (?1, ?2, ?3, ?4)').bind(teamId, teamName, user.id, at),
    env.DB.prepare("insert into team_members (team_id, user_id, role, created_at) values (?1, ?2, 'head_coach', ?3)").bind(teamId, user.id, at),
    env.DB.prepare('insert into players (id, team_id, first_name, last_initial, created_at) values (?1, ?2, ?3, ?4, ?5)').bind(playerId, teamId, firstName, initial, at),
    env.DB.prepare('insert into guardians (player_id, user_id, created_at) values (?1, ?2, ?3)').bind(playerId, user.id, at),
  ]);
  console.log(JSON.stringify({ event: 'team_created', team: teamId }));
  return json(await me(env, user));
}

/* Only the head coach issues invites. A parent invite names the player it is for. */
export async function createInvite(request, env, user, teamId) {
  if ((await roleOn(env, user, teamId)) !== 'head_coach') throw noAccess();
  const body = await readJson(request, 4096);
  const role = body?.role;
  if (role !== 'coach' && role !== 'parent') throw bad('An invite is for a coach or a parent.');
  let playerId = null;
  if (role === 'parent') {
    playerId = typeof body.playerId === 'string' ? body.playerId : '';
    const player = playerId ? await env.DB.prepare('select id from players where id = ?1 and team_id = ?2').bind(playerId, teamId).first() : null;
    if (!player) throw bad('Choose the player this parent belongs to.');
  }
  const code = randomToken(24);
  const expiresAt = later(INVITE_MS);
  await env.DB.prepare('insert into invites (code_hash, team_id, role, player_id, created_by, created_at, expires_at) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(await sha256Hex(code), teamId, role, playerId, user.id, now(), expiresAt)
    .run();
  return json({ code, expiresAt });
}

/* An invite works once. It can raise a role but never lower one. */
export async function redeemInvite(request, env, user) {
  const body = await readJson(request, 4096);
  const refuse = () => new HttpError(400, 'bad_invite', 'That invite is not valid any more. Ask your head coach for a new one.');
  if (typeof body?.code !== 'string' || !body.code || body.code.length > 200) throw refuse();
  const at = now();
  const invite = await env.DB.prepare(
    'update invites set used_by = ?1, used_at = ?2 where code_hash = ?3 and used_by is null and expires_at > ?2 returning team_id, role, player_id',
  )
    .bind(user.id, at, await sha256Hex(body.code))
    .first();
  if (!invite) throw refuse();

  const current = await roleOn(env, user, invite.team_id);
  const steps = [];
  if (!current) {
    steps.push(env.DB.prepare('insert into team_members (team_id, user_id, role, created_at) values (?1, ?2, ?3, ?4)').bind(invite.team_id, user.id, invite.role, at));
  } else if (RANK[invite.role] > RANK[current]) {
    steps.push(env.DB.prepare('update team_members set role = ?3 where team_id = ?1 and user_id = ?2').bind(invite.team_id, user.id, invite.role));
  }
  if (invite.player_id) {
    steps.push(env.DB.prepare('insert or ignore into guardians (player_id, user_id, created_at) values (?1, ?2, ?3)').bind(invite.player_id, user.id, at));
  }
  if (steps.length) await env.DB.batch(steps);
  console.log(JSON.stringify({ event: 'invite_used', team: invite.team_id, role: invite.role }));
  return json(await me(env, user));
}

/* GET lists a collection; PUT stores one document whole; DELETE removes it. */
export async function documents(request, env, user, { teamId, playerId, coll, id }) {
  if (!COLLS.has(coll)) throw notFound();
  if (id !== undefined && !DOC_ID.test(id)) throw notFound();
  if (!(await canUsePlayer(env, user, teamId, playerId))) throw noAccess();

  if (id === undefined) {
    if (request.method !== 'GET') throw notFound();
    const rows = (
      await env.DB.prepare('select id, data, updated_at from docs where team_id = ?1 and player_id = ?2 and coll = ?3 order by id').bind(teamId, playerId, coll).all()
    ).results;
    return json({ docs: rows.map((r) => ({ id: r.id, data: JSON.parse(r.data), updatedAt: r.updated_at })) });
  }

  if (request.method === 'PUT') {
    const body = await readJson(request, MAX_DOC_BYTES);
    const data = body?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad('A record must be an object.');
    const updatedAt = now();
    await env.DB.prepare(
      `insert into docs (team_id, player_id, coll, id, data, updated_at, updated_by) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       on conflict (team_id, player_id, coll, id) do update set data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
      .bind(teamId, playerId, coll, id, JSON.stringify(data), updatedAt, user.id)
      .run();
    return json({ ok: true, updatedAt });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('delete from docs where team_id = ?1 and player_id = ?2 and coll = ?3 and id = ?4').bind(teamId, playerId, coll, id).run();
    return json({ ok: true });
  }

  throw notFound();
}
