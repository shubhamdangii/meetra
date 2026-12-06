-- Count game starts without collecting account or device identifiers.
-- The client supplies a random session UUID; a game/session pair counts once.
create table if not exists private.game_play_sessions (
  game_id text not null,
  session_id uuid not null,
  started_at timestamptz not null default now(),
  primary key (game_id, session_id)
);
revoke all on private.game_play_sessions from public, anon, authenticated;

create or replace function public.record_game_play(p_game_id text, p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare inserted_count integer;
begin
  if p_game_id not in (
    'first-table', 'house-party', 'deep-end', 'this-or-that', 'never-have-i-ever', 'truth-or-dare',
    'speed-friending', 'undercover', 'mafia', 'heads-up', 'hot-seat', 'would-you-rather',
    'emoji-charades', 'two-truths', 'secret-vote', 'spin', 'antakshari', 'taboo',
    'dumb-charades', 'trivia', 'word-chain', 'story-chain', 'secret-santa'
  ) or p_session_id is null then
    raise exception 'Unknown game or missing session';
  end if;
  insert into private.game_play_sessions (game_id, session_id)
  values (p_game_id, p_session_id)
  on conflict do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count > 0;
end;
$$;
revoke all on function public.record_game_play(text, uuid) from public;
grant execute on function public.record_game_play(text, uuid) to anon, authenticated;

create or replace function public.game_play_counts()
returns table (game_id text, play_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select gps.game_id, count(*)::bigint
  from private.game_play_sessions gps
  group by gps.game_id
$$;
revoke all on function public.game_play_counts() from public;
grant execute on function public.game_play_counts() to anon, authenticated;
