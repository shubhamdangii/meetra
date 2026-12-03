-- =====================================================================
-- Migration 20261203010000 (approved 3 Dec 2026).
-- Fixes from the review of the Secret Santa online feature (no data changes; there are 0 games on live).
-- =====================================================================

-- 1. Join / leave could slip in while the host is drawing (a player in a drawn game with no pair,
--    or a pair for someone who left). Both now lock the game row first, like the draw does.
create or replace function public.santa_join(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); s public.santa_games;
begin
  if me is null then raise exception 'Log in to join'; end if;
  select * into s from public.santa_games where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'No game with that code'; end if;
  if exists (select 1 from public.santa_players p where p.game_id = s.id and p.user_id = me) then
    if s.drawn_at is null then update public.santa_players set name = btrim(p_name) where game_id = s.id and user_id = me; end if;
    return s.id;
  end if;
  if s.drawn_at is not null then raise exception 'Names for this game are already drawn'; end if;
  if (select count(*) from public.santa_players p where p.game_id = s.id) >= 30 then raise exception 'This game is full (30 players)'; end if;
  insert into public.santa_players (game_id, user_id, name) values (s.id, me, btrim(p_name));
  return s.id;
end $$;

create or replace function public.santa_leave(p_game uuid, p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); who uuid := coalesce(p_user, private.current_user_id()); s public.santa_games;
begin
  if who <> me and not private.santa_is_host(p_game) then raise exception 'Only the host can remove someone'; end if;
  select * into s from public.santa_games where id = p_game for update;
  if not found then raise exception 'No such game'; end if;
  if s.drawn_at is not null then raise exception 'Names are already drawn'; end if;
  delete from public.santa_players where game_id = p_game and user_id = who;
end $$;

-- 2. Drawing after the reveal time would reveal every pair at the same moment.
--    The draw now needs the reveal time to be at least 10 minutes away ("move the reveal time first").
create or replace function public.santa_draw(p_game uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; n int; s public.santa_games;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can draw'; end if;
  select * into s from public.santa_games where id = p_game for update;
  if s.drawn_at is not null then raise exception 'Names are already drawn'; end if;
  if s.reveal_at < now() + interval '10 minutes' then raise exception 'The reveal time is too close. Move it at least 10 minutes ahead, then draw'; end if;
  select array_agg(p.user_id order by random()) into ids from public.santa_players p where p.game_id = p_game;
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then raise exception 'You need at least 3 players to draw'; end if;
  insert into public.santa_pairs (game_id, giver_id, receiver_id)
    select p_game, ids[i], ids[(i % n) + 1] from generate_series(1, n) i;
  update public.santa_games set drawn_at = now() where id = p_game;
end $$;

-- 3. A post must point at a file in the poster's own folder of that game.
drop policy santa_media_add on public.santa_media;
create policy santa_media_add on public.santa_media for insert to authenticated
  with check (user_id = private.current_user_id() and private.santa_is_player(game_id) and private.santa_revealed(game_id)
    and path like game_id::text || '/' || auth.uid()::text || '/%');

-- 4. Only a real uuid counts as a game folder (36 dashes used to make the cast throw).
create or replace function private.santa_folder_game(path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(path, '/', 1)::uuid end
$$;

-- 5. The page asks the database whether the Santas are revealed (the phone clock only runs the countdown).
create or replace function public.santa_status(p_game uuid)
returns table (revealed boolean, server_now timestamptz) language sql stable security definer set search_path = '' as $$
  select private.santa_revealed(p_game), now()
  where private.santa_is_host(p_game) or private.santa_is_player(p_game)
$$;
revoke all on function public.santa_status(uuid) from public, anon;
grant execute on function public.santa_status(uuid) to authenticated;
