-- =====================================================================
-- Migration 20261203000000: Secret Santa, online version (approved 3 Dec 2026).
--
-- Secret Santa, online version. The one-phone game stays exactly as it is.
--   * A logged-in host creates a game: title, budget, theme, the exact reveal date and time,
--     and whether the host also plays. Friends join with a 6-letter code (logged in).
--   * The draw happens in the database (nobody gets themselves, everyone gives and gets once).
--   * WHO SEES WHAT (enforced by the database, using the database clock, not the phone's):
--       - the host sees every pair, always (their own Santa too, if they play);
--       - a player sees only the person THEY give to;
--       - after reveal_at every player sees every pair ("who was my Santa").
--   * After the reveal, players upload gift-opening photos/videos (private, only this game's
--     players and host can see them) and vote once per category: Funniest Gift,
--     Best Surprise, Most Creative Santa. Nobody can vote for their own post.
-- =====================================================================

-- ---------- tables ----------
create table public.santa_games (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),   -- no I, O, 0, 1 (easy to read out)
  host_id     uuid not null references public.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 60),
  budget      text check (char_length(budget) <= 30),
  theme       text check (char_length(theme) <= 40),
  reveal_at   timestamptz not null,
  drawn_at    timestamptz,
  created_at  timestamptz not null default now()
);

create table public.santa_players (
  game_id    uuid not null references public.santa_games (id) on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 30),
  joined_at  timestamptz not null default now(),
  primary key (game_id, user_id)
);

create table public.santa_pairs (
  game_id      uuid not null references public.santa_games (id) on delete cascade,
  giver_id     uuid not null references public.users (id) on delete cascade,
  receiver_id  uuid not null references public.users (id) on delete cascade,
  primary key (game_id, giver_id),
  unique (game_id, receiver_id),
  check (giver_id <> receiver_id)
);

create table public.santa_media (
  id          bigint generated always as identity primary key,
  game_id     uuid not null references public.santa_games (id) on delete cascade,
  user_id     uuid not null default private.current_user_id() references public.users (id) on delete cascade,
  path        text not null unique,                       -- <game id>/<login id>/<file> in bucket santa-media
  kind        text not null check (kind in ('photo', 'video')),
  caption     text check (char_length(caption) <= 140),
  created_at  timestamptz not null default now()
);
create index santa_media_game on public.santa_media (game_id);

create table public.santa_votes (
  game_id     uuid not null references public.santa_games (id) on delete cascade,
  voter_id    uuid not null references public.users (id) on delete cascade,
  category    text not null check (category in ('funniest', 'surprise', 'creative')),
  media_id    bigint not null references public.santa_media (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (game_id, voter_id, category)                 -- one vote per person per category (can be changed)
);

-- ---------- helpers ----------
create or replace function private.santa_is_host(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.santa_games s where s.id = g and s.host_id = private.current_user_id())
$$;
create or replace function private.santa_is_player(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.santa_players p where p.game_id = g and p.user_id = private.current_user_id())
$$;
create or replace function private.santa_revealed(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.santa_games s where s.id = g and s.drawn_at is not null and now() >= s.reveal_at)
$$;
-- for storage paths: the first folder must be a game id this person hosts or plays in
create or replace function private.santa_folder_game(path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(path, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(path, '/', 1)::uuid end
$$;
revoke all on function private.santa_is_host(uuid), private.santa_is_player(uuid), private.santa_revealed(uuid),
  private.santa_folder_game(text) from public, anon;
grant execute on function private.santa_is_host(uuid), private.santa_is_player(uuid), private.santa_revealed(uuid),
  private.santa_folder_game(text) to authenticated;

-- ---------- row level security: read only, all writes go through the functions below ----------
alter table public.santa_games   enable row level security;
alter table public.santa_players enable row level security;
alter table public.santa_pairs   enable row level security;
alter table public.santa_media   enable row level security;
alter table public.santa_votes   enable row level security;

create policy santa_games_read on public.santa_games for select to authenticated
  using (private.santa_is_host(id) or private.santa_is_player(id));
create policy santa_players_read on public.santa_players for select to authenticated
  using (private.santa_is_host(game_id) or private.santa_is_player(game_id));
-- THE reveal rule: host always; your own pair always; everyone else's only after reveal_at
create policy santa_pairs_read on public.santa_pairs for select to authenticated
  using (private.santa_is_host(game_id)
      or giver_id = private.current_user_id()
      or (private.santa_is_player(game_id) and private.santa_revealed(game_id)));
create policy santa_media_read on public.santa_media for select to authenticated
  using (private.santa_is_host(game_id) or private.santa_is_player(game_id));
create policy santa_media_add on public.santa_media for insert to authenticated
  with check (user_id = private.current_user_id() and private.santa_is_player(game_id) and private.santa_revealed(game_id));
create policy santa_media_remove on public.santa_media for delete to authenticated
  using (user_id = private.current_user_id() or private.santa_is_host(game_id));
create policy santa_votes_read on public.santa_votes for select to authenticated
  using (private.santa_is_host(game_id) or private.santa_is_player(game_id));

-- ---------- functions the app calls ----------
create or replace function public.santa_create(p_title text, p_budget text, p_theme text, p_reveal_at timestamptz,
  p_play boolean, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); c text; g uuid;
begin
  if me is null then raise exception 'Log in to host a Secret Santa'; end if;
  if p_reveal_at < now() + interval '10 minutes' then raise exception 'Pick a reveal time at least 10 minutes from now'; end if;
  if p_reveal_at > now() + interval '1 year' then raise exception 'Pick a reveal time within a year'; end if;
  if (select count(*) from public.santa_games s where s.host_id = me and s.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You can create up to 10 games a day'; end if;
  loop
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from public.santa_games s where s.code = c);
  end loop;
  insert into public.santa_games (code, host_id, title, budget, theme, reveal_at)
    values (c, me, btrim(p_title), nullif(btrim(p_budget), ''), nullif(btrim(p_theme), ''), p_reveal_at) returning id into g;
  if p_play then insert into public.santa_players (game_id, user_id, name) values (g, me, btrim(p_name)); end if;
  return c;
end $$;

create or replace function public.santa_join(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); s public.santa_games;
begin
  if me is null then raise exception 'Log in to join'; end if;
  select * into s from public.santa_games where code = upper(btrim(p_code));
  if not found then raise exception 'No game with that code'; end if;
  if exists (select 1 from public.santa_players p where p.game_id = s.id and p.user_id = me) then
    update public.santa_players set name = btrim(p_name) where game_id = s.id and user_id = me and s.drawn_at is null;
    return s.id;
  end if;
  if s.drawn_at is not null then raise exception 'Names for this game are already drawn'; end if;
  if (select count(*) from public.santa_players p where p.game_id = s.id) >= 30 then raise exception 'This game is full (30 players)'; end if;
  insert into public.santa_players (game_id, user_id, name) values (s.id, me, btrim(p_name));
  return s.id;
end $$;

create or replace function public.santa_leave(p_game uuid, p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); who uuid := coalesce(p_user, private.current_user_id());
begin
  if who <> me and not private.santa_is_host(p_game) then raise exception 'Only the host can remove someone'; end if;
  if exists (select 1 from public.santa_games s where s.id = p_game and s.drawn_at is not null) then
    raise exception 'Names are already drawn'; end if;
  delete from public.santa_players where game_id = p_game and user_id = who;
end $$;

-- the draw: a random single loop (A gives to B, B to C ... last to A), so nobody ever gets themselves
create or replace function public.santa_draw(p_game uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; n int;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can draw'; end if;
  perform 1 from public.santa_games s where s.id = p_game and s.drawn_at is null for update;
  if not found then raise exception 'Names are already drawn'; end if;
  select array_agg(p.user_id order by random()) into ids from public.santa_players p where p.game_id = p_game;
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then raise exception 'You need at least 3 players to draw'; end if;
  insert into public.santa_pairs (game_id, giver_id, receiver_id)
    select p_game, ids[i], ids[(i % n) + 1] from generate_series(1, n) i;
  update public.santa_games set drawn_at = now() where id = p_game;
end $$;

create or replace function public.santa_set_reveal(p_game uuid, p_reveal_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can change the reveal time'; end if;
  if private.santa_revealed(p_game) then raise exception 'Santas are already revealed'; end if;
  if p_reveal_at < now() + interval '1 minute' or p_reveal_at > now() + interval '1 year' then raise exception 'Pick a time in the future (within a year)'; end if;
  update public.santa_games set reveal_at = p_reveal_at where id = p_game;
end $$;

create or replace function public.santa_vote(p_game uuid, p_category text, p_media bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id();
begin
  if not private.santa_is_player(p_game) then raise exception 'Only players can vote'; end if;
  if not private.santa_revealed(p_game) then raise exception 'Voting opens after the reveal'; end if;
  if not exists (select 1 from public.santa_media m where m.id = p_media and m.game_id = p_game) then raise exception 'That post is not in this game'; end if;
  if exists (select 1 from public.santa_media m where m.id = p_media and m.user_id = me) then raise exception 'You cannot vote for your own post'; end if;
  insert into public.santa_votes (game_id, voter_id, category, media_id) values (p_game, me, p_category, p_media)
    on conflict (game_id, voter_id, category) do update set media_id = excluded.media_id, created_at = now();
end $$;

-- the host can delete the whole game (players, pairs, posts, votes go with it; the app removes the files first)
create or replace function public.santa_delete(p_game uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can delete the game'; end if;
  delete from public.santa_games where id = p_game;
end $$;

revoke all on function public.santa_create(text, text, text, timestamptz, boolean, text), public.santa_join(text, text),
  public.santa_leave(uuid, uuid), public.santa_draw(uuid), public.santa_set_reveal(uuid, timestamptz),
  public.santa_vote(uuid, text, bigint), public.santa_delete(uuid) from public, anon;
grant execute on function public.santa_create(text, text, text, timestamptz, boolean, text), public.santa_join(text, text),
  public.santa_leave(uuid, uuid), public.santa_draw(uuid), public.santa_set_reveal(uuid, timestamptz),
  public.santa_vote(uuid, text, bigint), public.santa_delete(uuid) to authenticated;

-- ---------- photos and videos: private bucket, 25 MB a file ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('santa-media', 'santa-media', false, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

create policy santa_files_read on storage.objects for select to authenticated
  using (bucket_id = 'santa-media' and (private.santa_is_host(private.santa_folder_game(name)) or private.santa_is_player(private.santa_folder_game(name))));
create policy santa_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'santa-media' and (storage.foldername(name))[2] = auth.uid()::text
    and private.santa_is_player(private.santa_folder_game(name)) and private.santa_revealed(private.santa_folder_game(name)));
create policy santa_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'santa-media' and ((storage.foldername(name))[2] = auth.uid()::text or private.santa_is_host(private.santa_folder_game(name))));
