-- Sprint 3: stored files (clips and photos) in one private bucket.
-- The bytes live in R2; these tables say whose they are and how far an upload got.

-- One row per stored file. `kind` decides its limits and its life:
--   original  the file as picked, up to 700 MB, kept up to 60 days
--   playback  the small copy with sound, kept until someone deletes it
--   poster    one still frame
--   photo     a picture added as a clip
create table files (
  id text primary key,
  team_id text not null references teams (id) on delete cascade,
  player_id text not null references players (id) on delete cascade,
  kind text not null check (kind in ('original', 'playback', 'poster', 'photo')),
  content_type text not null,
  bytes integer not null check (bytes > 0),
  name text not null default '',
  status text not null check (status in ('uploading', 'ready')),
  upload_id text,
  part_bytes integer not null,
  starred integer not null default 0 check (starred in (0, 1)),
  keep_until text,
  created_by text not null references users (id),
  created_at text not null,
  ready_at text
);
create index files_by_player on files (team_id, player_id, created_at);
create index files_by_pool on files (kind, status, starred, created_at);

-- The parts of an upload that have arrived, so it can resume after a dropped connection.
create table file_parts (
  file_id text not null references files (id) on delete cascade,
  n integer not null,
  etag text not null,
  bytes integer not null,
  primary key (file_id, n)
);

-- One-hour links for playing a file. Only the hash of the link's token is kept.
create table play_links (
  token_hash text primary key,
  file_id text not null references files (id) on delete cascade,
  expires_at text not null
);
create index play_links_by_expiry on play_links (expires_at);

-- A parent or guardian's agreement, per player, before anything about that player is stored as video.
-- Withdrawing it deletes the row and that player's stored files.
create table consents (
  player_id text not null references players (id) on delete cascade,
  kind text not null check (kind in ('video')),
  given_by text not null references users (id),
  given_at text not null,
  primary key (player_id, kind)
);

-- When the last weekly backup was written, and other single values the Worker keeps.
create table kept_values (
  name text primary key,
  value text not null,
  updated_at text not null
);
