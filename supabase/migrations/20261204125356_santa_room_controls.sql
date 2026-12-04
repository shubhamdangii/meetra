-- Scene / online Secret Santa room controls and synchronized participant state.
alter table public.santa_games add column if not exists current_round integer not null default 1;
alter table public.santa_games add column if not exists join_open boolean not null default false;
alter table public.santa_games add column if not exists join_until timestamptz;
alter table public.santa_players add column if not exists status text not null default 'active';
alter table public.santa_players add column if not exists last_seen_at timestamptz not null default now();
alter table public.santa_players add column if not exists can_rejoin boolean not null default false;
alter table public.santa_players add column if not exists joined_round integer not null default 1;
alter table public.santa_players drop constraint if exists santa_players_status_check;
alter table public.santa_players add constraint santa_players_status_check check (status in ('active','left','removed'));
alter table public.santa_pairs add column if not exists round_no integer not null default 1;
alter table public.santa_pairs drop constraint if exists santa_pairs_pkey;
alter table public.santa_pairs drop constraint if exists santa_pairs_game_id_receiver_id_key;
alter table public.santa_pairs add constraint santa_pairs_pkey primary key (game_id, round_no, giver_id);
alter table public.santa_pairs add constraint santa_pairs_round_receiver_key unique (game_id, round_no, receiver_id);
alter table public.santa_media add column if not exists round_no integer not null default 1;
alter table public.santa_votes add column if not exists round_no integer not null default 1;
alter table public.santa_votes drop constraint if exists santa_votes_pkey;
alter table public.santa_votes add constraint santa_votes_pkey primary key (game_id, round_no, voter_id, category);

create table if not exists public.santa_join_requests (
  game_id uuid not null references public.santa_games(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  status text not null default 'pending' check (status in ('pending','accepted_current','queued_next','rejected')),
  requested_at timestamptz not null default now(), decided_at timestamptz,
  decided_by uuid references public.users(id) on delete set null,
  primary key (game_id,user_id)
);
alter table public.santa_join_requests enable row level security;
revoke all on public.santa_join_requests from public,anon,authenticated;
grant select on public.santa_join_requests to authenticated;
create index if not exists santa_join_requests_pending_idx on public.santa_join_requests(game_id,requested_at) where status='pending';

create or replace function private.santa_has_request(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.santa_join_requests r where r.game_id=g and r.user_id=private.current_user_id())
$$;
create or replace function private.santa_in_current_round(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.santa_players p join public.santa_games s on s.id=p.game_id
    where p.game_id=g and p.user_id=private.current_user_id() and p.status='active' and p.joined_round<=s.current_round)
$$;
create or replace function private.santa_is_player(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$ select private.santa_in_current_round(g) $$;
revoke all on function private.santa_has_request(uuid),private.santa_in_current_round(uuid),private.santa_is_player(uuid) from public,anon;
grant execute on function private.santa_has_request(uuid),private.santa_in_current_round(uuid),private.santa_is_player(uuid) to authenticated;

drop policy if exists santa_games_read on public.santa_games;
create policy santa_games_read on public.santa_games for select to authenticated
  using(private.santa_is_host(id) or private.santa_is_player(id) or private.santa_has_request(id));
drop policy if exists santa_players_read on public.santa_players;
create policy santa_players_read on public.santa_players for select to authenticated
  using(private.santa_is_host(game_id) or private.santa_is_player(game_id) or private.santa_has_request(game_id));
create policy santa_join_requests_read on public.santa_join_requests for select to authenticated
  using(user_id=private.current_user_id() or private.santa_is_host(game_id));
drop policy if exists santa_media_add on public.santa_media;
create policy santa_media_add on public.santa_media for insert to authenticated
  with check(user_id=private.current_user_id() and private.santa_in_current_round(game_id) and private.santa_revealed(game_id)
    and round_no=(select current_round from public.santa_games where id=game_id)
    and path like game_id::text||'/'||auth.uid()::text||'/%');

create or replace function public.santa_join(p_code text,p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid:=private.current_user_id(); s public.santa_games; p public.santa_players;
begin
  if me is null then raise exception 'Log in to join'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 30 then raise exception 'Name needs 1 to 30 characters'; end if;
  select * into s from public.santa_games where code=upper(btrim(p_code)) for update;
  if not found then raise exception 'No game with that code'; end if;
  select * into p from public.santa_players where game_id=s.id and user_id=me;
  if found and p.status='active' then
    if s.drawn_at is null then update public.santa_players set name=btrim(p_name),last_seen_at=now() where game_id=s.id and user_id=me; end if;
    return s.id;
  end if;
  if found and p.status='removed' and not p.can_rejoin then raise exception 'The host removed you from this room'; end if;
  if s.drawn_at is not null then
    if s.join_open and s.join_until>now() then
      insert into public.santa_join_requests(game_id,user_id,name,status) values(s.id,me,btrim(p_name),'pending')
      on conflict(game_id,user_id) do update set name=excluded.name,status='pending',requested_at=now(),decided_at=null,decided_by=null
      where public.santa_join_requests.status='rejected';
    else
      if s.join_open and s.join_until<=now() then
        update public.santa_games set join_open=false where id=s.id;
        update public.santa_join_requests set status='rejected',decided_at=now(),decided_by=s.host_id where game_id=s.id and status='pending';
      end if;
      insert into public.santa_join_requests(game_id,user_id,name,status,decided_at,decided_by)
      values(s.id,me,btrim(p_name),'rejected',now(),s.host_id) on conflict(game_id,user_id) do nothing;
    end if;
    return s.id;
  end if;
  if found then
    update public.santa_players set name=btrim(p_name),status='active',can_rejoin=false,last_seen_at=now(),joined_round=s.current_round where game_id=s.id and user_id=me;
    delete from public.santa_join_requests where game_id=s.id and user_id=me; return s.id;
  end if;
  if (select count(*) from public.santa_players where game_id=s.id and status='active')>=30 then raise exception 'This game is full (30 players)'; end if;
  insert into public.santa_players(game_id,user_id,name,last_seen_at,joined_round) values(s.id,me,btrim(p_name),now(),s.current_round);
  return s.id;
end $$;

create or replace function public.santa_draw(p_game uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; n int; r int; reveal_time timestamptz;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can draw'; end if;
  select current_round,reveal_at into r,reveal_time from public.santa_games where id=p_game and drawn_at is null for update;
  if not found then raise exception 'Names are already drawn'; end if;
  if reveal_time<now()+interval '10 minutes' then raise exception 'The reveal time is too close to draw'; end if;
  select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=r;
  n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'You need at least 3 players to draw'; end if;
  insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id)
    select p_game,r,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
  update public.santa_games set drawn_at=now() where id=p_game;
end $$;

create or replace function public.santa_join_window(p_game uuid,p_open boolean,p_minutes int default 10)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can change the joining window'; end if;
  if p_open then
    if p_minutes not in (5,10,15,30) then raise exception 'Choose a 5, 10, 15 or 30 minute window'; end if;
    update public.santa_games set join_open=true,join_until=least(now()+make_interval(mins=>p_minutes),reveal_at)
      where id=p_game and drawn_at is not null and reveal_at>now();
    if not found then raise exception 'The joining window is available only while the draw is in progress'; end if;
  else
    update public.santa_games set join_open=false where id=p_game;
    update public.santa_join_requests set status='rejected',decided_at=now(),decided_by=private.current_user_id()
      where game_id=p_game and status='pending';
  end if;
end $$;

create or replace function public.santa_decide_join(p_game uuid,p_user uuid,p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.santa_games; r public.santa_join_requests; ids uuid[]; n int;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can review join requests'; end if;
  select * into s from public.santa_games where id=p_game for update;
  select * into r from public.santa_join_requests where game_id=p_game and user_id=p_user for update;
  if not found then raise exception 'Join request not found'; end if;
  if p_decision='reject' then update public.santa_join_requests set status='rejected',decided_at=now(),decided_by=private.current_user_id() where game_id=p_game and user_id=p_user; return; end if;
  if p_decision not in ('current','next') then raise exception 'Choose current draw, next round or reject'; end if;
  if not s.join_open or s.join_until<=now() or s.drawn_at is null or s.reveal_at<=now() then
    if s.join_open and s.join_until<=now() then
      update public.santa_games set join_open=false where id=p_game;
      update public.santa_join_requests set status='rejected',decided_at=now(),decided_by=s.host_id where game_id=p_game and status='pending'; return;
    end if;
    raise exception 'The joining window is closed';
  end if;
  if r.status<>'pending' then raise exception 'This request has already been decided'; end if;
  if (select count(*) from public.santa_players where game_id=p_game and status='active')>=30 then raise exception 'This game is full (30 players)'; end if;
  insert into public.santa_players(game_id,user_id,name,status,last_seen_at,joined_round,can_rejoin)
    values(p_game,p_user,r.name,'active',now(),case when p_decision='current' then s.current_round else s.current_round+1 end,false)
    on conflict(game_id,user_id) do update set name=excluded.name,status='active',last_seen_at=now(),joined_round=excluded.joined_round,can_rejoin=false;
  update public.santa_join_requests set status=case when p_decision='current' then 'accepted_current' else 'queued_next' end,decided_at=now(),decided_by=private.current_user_id()
    where game_id=p_game and user_id=p_user;
  if p_decision='current' then
    delete from public.santa_pairs where game_id=p_game and round_no=s.current_round;
    select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=s.current_round;
    n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'At least 3 active players are needed to redraw'; end if;
    insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,s.current_round,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
  end if;
end $$;

create or replace function public.santa_start_next_round(p_game uuid,p_reveal_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.santa_games; ids uuid[]; n int; r int;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can start another round'; end if;
  select * into s from public.santa_games where id=p_game for update;
  if s.drawn_at is null or s.reveal_at>now() then raise exception 'The current round must be revealed first'; end if;
  if s.join_open then raise exception 'Close the joining window first'; end if;
  if p_reveal_at<now()+interval '10 minutes' or p_reveal_at>now()+interval '1 year' then raise exception 'Choose a reveal time at least 10 minutes away'; end if;
  r:=s.current_round+1;
  select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=r;
  n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'At least 3 active players are needed for another round'; end if;
  update public.santa_games set current_round=r,reveal_at=p_reveal_at,drawn_at=null,join_open=false,join_until=null where id=p_game;
  insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,r,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
  update public.santa_games set drawn_at=now() where id=p_game;
end $$;

create or replace function public.santa_heartbeat(p_game uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.santa_players set last_seen_at=now() where game_id=p_game and user_id=private.current_user_id() and status='active';
  get diagnostics n=row_count; return n=1;
end $$;

create or replace function public.santa_leave(p_game uuid,p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid:=private.current_user_id(); who uuid:=coalesce(p_user,private.current_user_id());
begin
  if who<>me and not private.santa_is_host(p_game) then raise exception 'Only the host can remove someone'; end if;
  perform 1 from public.santa_games where id=p_game for update;
  if not found then raise exception 'Room not found'; end if;
  update public.santa_players set status=case when who=me then 'left' else 'removed' end,can_rejoin=false
    where game_id=p_game and user_id=who and status='active';
end $$;

create or replace function public.santa_allow_rejoin(p_game uuid,p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can allow someone back'; end if;
  perform 1 from public.santa_games where id=p_game for update;
  if not found then raise exception 'Room not found'; end if;
  update public.santa_players set can_rejoin=true where game_id=p_game and user_id=p_user and status='removed';
  if not found then raise exception 'That removed participant is not in this room'; end if;
end $$;

create or replace function public.santa_handle_departure(p_game uuid,p_user uuid,p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.santa_games; ids uuid[]; n int; outgoing uuid; incoming uuid;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can handle a participant leaving'; end if;
  if p_action not in ('keep','skip','redraw') then raise exception 'Choose keep, skip or redraw'; end if;
  select * into s from public.santa_games where id=p_game for update;
  if p_action='keep' then return; end if;
  if p_action='skip' then
    select receiver_id into outgoing from public.santa_pairs where game_id=p_game and round_no=s.current_round and giver_id=p_user for update;
    select giver_id into incoming from public.santa_pairs where game_id=p_game and round_no=s.current_round and receiver_id=p_user for update;
    if outgoing is null or incoming is null then raise exception 'That participant has no assignment in this draw'; end if;
    delete from public.santa_pairs where game_id=p_game and round_no=s.current_round and (giver_id=p_user or receiver_id=p_user);
    if incoming <> outgoing then
      insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) values(p_game,s.current_round,incoming,outgoing);
    else
      raise exception 'Cannot skip this participant without creating a self-assignment';
    end if;
    return;
  end if;
  select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=s.current_round;
  n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'At least 3 active players are needed to redraw'; end if;
  delete from public.santa_pairs where game_id=p_game and round_no=s.current_round;
  insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,s.current_round,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
end $$;

drop function if exists public.santa_status(uuid);
create function public.santa_status(p_game uuid)
returns table(revealed boolean,server_now timestamptz,current_round integer,draw_status text,join_open boolean,join_until timestamptz,pending_requests integer,my_request_status text)
language sql stable security definer set search_path = '' as $$
  select private.santa_revealed(p_game),now(),s.current_round,
    case when s.drawn_at is null then 'not_started' when now()>=s.reveal_at then 'completed' else 'in_progress' end,
    s.join_open and s.join_until>now(),s.join_until,
    (select count(*)::int from public.santa_join_requests r where r.game_id=p_game and r.status='pending'),
    (select r.status from public.santa_join_requests r where r.game_id=p_game and r.user_id=private.current_user_id())
  from public.santa_games s where s.id=p_game
    and (private.santa_is_host(p_game) or private.santa_is_player(p_game) or private.santa_has_request(p_game))
$$;

revoke all on function public.santa_join(text,text),public.santa_draw(uuid),public.santa_join_window(uuid,boolean,int),public.santa_decide_join(uuid,uuid,text),
  public.santa_start_next_round(uuid,timestamptz),public.santa_heartbeat(uuid),public.santa_leave(uuid,uuid),public.santa_allow_rejoin(uuid,uuid),
  public.santa_handle_departure(uuid,uuid,text),public.santa_status(uuid) from public,anon;
grant execute on function public.santa_join(text,text),public.santa_draw(uuid),public.santa_join_window(uuid,boolean,int),public.santa_decide_join(uuid,uuid,text),
  public.santa_start_next_round(uuid,timestamptz),public.santa_heartbeat(uuid),public.santa_leave(uuid,uuid),public.santa_allow_rejoin(uuid,uuid),
  public.santa_handle_departure(uuid,uuid,text),public.santa_status(uuid) to authenticated;

create or replace function public.santa_vote(p_game uuid,p_category text,p_media bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid:=private.current_user_id(); r int;
begin
  if not private.santa_is_player(p_game) then raise exception 'Only current-round players can vote'; end if;
  if not private.santa_revealed(p_game) then raise exception 'Voting opens after the reveal'; end if;
  select current_round into r from public.santa_games where id=p_game;
  if p_category not in ('funniest','surprise','creative') then raise exception 'Unknown vote category'; end if;
  if not exists(select 1 from public.santa_media m where m.id=p_media and m.game_id=p_game and m.round_no=r) then raise exception 'That post is not in this round'; end if;
  if exists(select 1 from public.santa_media m where m.id=p_media and m.user_id=me) then raise exception 'You cannot vote for your own post'; end if;
  insert into public.santa_votes(game_id,round_no,voter_id,category,media_id) values(p_game,r,me,p_category,p_media)
    on conflict(game_id,round_no,voter_id,category) do update set media_id=excluded.media_id,created_at=now();
end $$;
revoke all on function public.santa_vote(uuid,text,bigint) from public,anon;
grant execute on function public.santa_vote(uuid,text,bigint) to authenticated;

do $$ begin
  begin alter publication supabase_realtime add table public.santa_games; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.santa_players; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.santa_pairs; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.santa_join_requests; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.santa_media; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.santa_votes; exception when duplicate_object then null; end;
end $$;
alter table public.santa_games replica identity full;
alter table public.santa_players replica identity full;
alter table public.santa_pairs replica identity full;
alter table public.santa_join_requests replica identity full;
alter table public.santa_media replica identity full;
alter table public.santa_votes replica identity full;
