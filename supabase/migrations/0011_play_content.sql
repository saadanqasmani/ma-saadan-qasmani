-- Game night: things written about the people who play.
--
-- Biryani Run's trivia, nicknames and jokes are about real friends, and this
-- repository is public, so the words live here and never in the code. Read
-- with the service role through /api/play only: row level security is on and
-- there is no policy, so the anon key sees nothing.

create table if not exists play_content (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table play_content enable row level security;
revoke all on play_content from anon, authenticated;
