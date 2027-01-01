-- Game night.
--
-- Rooms, the people in them and the guesses they make, for the party games
-- behind the second egg. Everything is read and written through /api/play
-- with the service role, behind the play cookie, so no table has a public
-- policy and the claim function is not executable by the anon key. That is
-- what keeps a player from reading the character on their own head.

create table if not exists play_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  game text not null default 'who',
  phase text not null default 'lobby',
  state jsonb not null default '{}'::jsonb,
  round int not null default 1,
  host_id uuid,
  turn_player_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists play_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references play_rooms (id) on delete cascade,
  name text not null,
  token_hash text not null,
  color int not null default 0,
  seat int not null default 0,
  written text,
  assigned text,
  assigned_from uuid,
  finished_at timestamptz,
  place int,
  round_points int not null default 0,
  score int not null default 0,
  hand int[] not null default '{}',
  joined_at timestamptz not null default now()
);

-- When the player's phone last asked for the room, so empty seats can be given up.
alter table play_players add column if not exists seen_at timestamptz not null default now();

create index if not exists play_players_room on play_players (room_id);

create table if not exists play_guesses (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references play_rooms (id) on delete cascade,
  player_id uuid not null references play_players (id) on delete cascade,
  round int not null,
  guess text not null,
  correct boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists play_guesses_room on play_guesses (room_id, created_at desc);

-- The cards game: what each player put down for a prompt. Hands live on the
-- player row and are only ever sent back to the player who holds them.
create table if not exists play_plays (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references play_rooms (id) on delete cascade,
  player_id uuid not null references play_players (id) on delete cascade,
  round int not null,
  cards int[] not null,
  won boolean not null default false,
  created_at timestamptz not null default now(),
  unique (room_id, round, player_id)
);

alter table play_plays enable row level security;
alter table play_rooms enable row level security;
alter table play_players enable row level security;
alter table play_guesses enable row level security;

-- Hands out the next place to a player who has just guessed right. The room
-- row is locked first, so two people guessing in the same second cannot both
-- be first. Returns the place, or null if the player had already finished.
create or replace function play_claim_place(p_room uuid, p_player uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  next_place int;
  pts int;
begin
  perform 1 from play_rooms where id = p_room for update;

  if exists (select 1 from play_players where id = p_player and finished_at is not null) then
    return null;
  end if;

  select count(*) + 1 into next_place
  from play_players
  where room_id = p_room and finished_at is not null;

  pts := case next_place when 1 then 5 when 2 then 3 when 3 then 2 else 1 end;

  update play_players
  set finished_at = now(), place = next_place, round_points = pts, score = score + pts
  where id = p_player and room_id = p_room;

  update play_rooms set updated_at = now() where id = p_room;
  return next_place;
end;
$$;

revoke all on function play_claim_place(uuid, uuid) from public;
revoke all on function play_claim_place(uuid, uuid) from anon, authenticated;
grant execute on function play_claim_place(uuid, uuid) to service_role;
