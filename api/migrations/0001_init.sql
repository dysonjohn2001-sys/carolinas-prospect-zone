-- Sprint 1: sign-in, teams and the six existing collections.
-- Every secret value (session token, login code, state, invite code) is stored
-- as a SHA-256 hash only. Times are ISO 8601 text in UTC.

create table users (
  id text primary key,
  google_sub text not null unique,
  email text not null,
  name text not null default '',
  created_at text not null,
  last_seen_at text not null
);

create table sessions (
  token_hash text primary key,
  user_id text not null references users (id) on delete cascade,
  created_at text not null,
  expires_at text not null
);
create index sessions_user on sessions (user_id);

create table auth_states (
  state_hash text primary key,
  challenge text not null,
  return_url text not null,
  expires_at text not null
);

create table login_codes (
  code_hash text primary key,
  user_id text not null references users (id) on delete cascade,
  challenge text not null,
  expires_at text not null
);

create table teams (
  id text primary key,
  name text not null,
  created_by text not null references users (id),
  created_at text not null
);

create table team_members (
  team_id text not null references teams (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  role text not null check (role in ('head_coach', 'coach', 'parent')),
  created_at text not null,
  primary key (team_id, user_id)
);
create index team_members_user on team_members (user_id);

create table players (
  id text primary key,
  team_id text not null references teams (id) on delete cascade,
  first_name text not null,
  last_initial text not null default '',
  created_at text not null
);
create index players_team on players (team_id);

create table guardians (
  player_id text not null references players (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  created_at text not null,
  primary key (player_id, user_id)
);
create index guardians_user on guardians (user_id);

create table invites (
  code_hash text primary key,
  team_id text not null references teams (id) on delete cascade,
  role text not null check (role in ('coach', 'parent')),
  player_id text references players (id) on delete cascade,
  created_by text not null references users (id),
  created_at text not null,
  expires_at text not null,
  used_by text references users (id),
  used_at text
);

-- The six collections the screens already use, one row per document, with the
-- record kept as JSON exactly as the app wrote it.
create table docs (
  team_id text not null references teams (id) on delete cascade,
  player_id text not null references players (id) on delete cascade,
  coll text not null check (coll in ('workouts', 'drills', 'videos', 'goals', 'journal', 'meta')),
  id text not null,
  data text not null,
  updated_at text not null,
  updated_by text not null references users (id),
  primary key (team_id, player_id, coll, id)
);
