-- Online Santa: enforce room privacy, expiry, immutable revealed rounds and safe deletion.
alter table public.santa_games add column assignment_revision integer not null default 1;
alter table public.santa_games add column draw_needs_repair boolean not null default false;
alter table public.santa_games add column deleting boolean not null default false;

-- Requesters may read their own request, not the private roster or assignments.
drop policy santa_players_read on public.santa_players;
create policy santa_players_read on public.santa_players for select to authenticated
 using (private.santa_is_host(game_id) or private.santa_is_player(game_id) or user_id=private.current_user_id());
create function private.santa_round_member(g uuid,r integer) returns boolean
language sql stable security definer set search_path='' as $$
 select private.santa_is_player(g) and exists(select 1 from public.santa_pairs p where p.game_id=g and p.round_no=r and p.giver_id=private.current_user_id())
$$;
revoke all on function private.santa_round_member(uuid,integer) from public,anon;
grant execute on function private.santa_round_member(uuid,integer) to authenticated;
drop policy santa_pairs_read on public.santa_pairs;
create policy santa_pairs_read on public.santa_pairs for select to authenticated using (
 private.santa_is_host(game_id) or (private.santa_is_player(game_id) and
 exists(select 1 from public.santa_games g where g.id=game_id and
   ((round_no=g.current_round and not g.draw_needs_repair and not g.deleting and
      (giver_id=private.current_user_id() or (private.santa_round_member(game_id,round_no) and private.santa_revealed(g.id)))) or
    (round_no<g.current_round and private.santa_round_member(game_id,round_no))))));

-- Compute expiry on reads even when nobody has called a mutation; synchronize on next write.
create function private.santa_expire_window(g uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.santa_games set join_open=false where id=g and join_open and (join_until is null or join_until<=now() or reveal_at<=now());
 if found then update public.santa_join_requests set status='rejected',decided_at=now() where game_id=g and status='pending'; end if;
end $$;
revoke all on function private.santa_expire_window(uuid) from public,anon,authenticated;

create or replace function public.santa_join(p_code text,p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid:=private.current_user_id(); s public.santa_games; p public.santa_players;
begin
  if me is null then raise exception 'Log in to join'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 30 then raise exception 'Name needs 1 to 30 characters'; end if;
  select * into s from public.santa_games where code=upper(btrim(p_code)) for update;
  if not found then raise exception 'No game with that code'; end if;
  if s.deleting then raise exception 'This room is being deleted'; end if;
  perform private.santa_expire_window(s.id);
  select * into s from public.santa_games where id=s.id;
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
      where public.santa_join_requests.status<>'pending';
    else
      if s.join_open and s.join_until<=now() then
        update public.santa_games set join_open=false where id=s.id;
        update public.santa_join_requests set status='rejected',decided_at=now(),decided_by=s.host_id where game_id=s.id and status='pending';
      end if;
      insert into public.santa_join_requests(game_id,user_id,name,status,decided_at,decided_by)
      values(s.id,me,btrim(p_name),'rejected',now(),s.host_id) on conflict(game_id,user_id) do update set status='rejected',decided_at=now() where public.santa_join_requests.status<>'rejected';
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

create or replace function public.santa_join_window(p_game uuid,p_open boolean,p_minutes int default 10)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can change the joining window'; end if;
  perform 1 from public.santa_games where id=p_game and not deleting for update;
  if not found then raise exception 'Room unavailable'; end if;
  perform private.santa_expire_window(p_game);
  if p_open then
    if p_minutes is null or p_minutes not in (5,10,15,30) then raise exception 'Choose a 5, 10, 15 or 30 minute window'; end if;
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
  if s.deleting then raise exception 'Room unavailable'; end if;
  perform private.santa_expire_window(p_game);
  select * into s from public.santa_games where id=p_game;
  select * into r from public.santa_join_requests where game_id=p_game and user_id=p_user for update;
  if not found then raise exception 'Join request not found'; end if;
  if p_decision='reject' then if r.status<>'pending' then raise exception 'This request has already been decided'; end if; update public.santa_join_requests set status='rejected',decided_at=now(),decided_by=private.current_user_id() where game_id=p_game and user_id=p_user; return; end if;
  if p_decision is null or p_decision not in ('current','next') then raise exception 'Choose current draw, next round or reject'; end if;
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
    n:=coalesce(array_length(ids,1),0);
    if n<3 then
      if not s.draw_needs_repair then raise exception 'At least 3 active players are needed to redraw'; end if;
      update public.santa_games set assignment_revision=assignment_revision+1 where id=p_game;
      return;
    end if;
    insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,s.current_round,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
    update public.santa_games set assignment_revision=assignment_revision+1,draw_needs_repair=false where id=p_game;
  end if;
end $$;

create or replace function public.santa_start_next_round(p_game uuid,p_reveal_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.santa_games; ids uuid[]; n int; r int;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can start another round'; end if;
  select * into s from public.santa_games where id=p_game for update;
  if s.deleting then raise exception 'Room unavailable'; end if;
  perform private.santa_expire_window(p_game);
  select * into s from public.santa_games where id=p_game;
  if s.drawn_at is null or s.reveal_at>now() then raise exception 'The current round must be revealed first'; end if;
  if s.join_open then raise exception 'Close the joining window first'; end if;
  if p_reveal_at is null or p_reveal_at<now()+interval '10 minutes' or p_reveal_at>now()+interval '1 year' then raise exception 'Choose a reveal time at least 10 minutes away'; end if;
  r:=s.current_round+1;
  select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=r;
  n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'At least 3 active players are needed for another round'; end if;
  update public.santa_games set current_round=r,reveal_at=p_reveal_at,drawn_at=null,join_open=false,join_until=null,assignment_revision=1,draw_needs_repair=false where id=p_game;
  insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,r,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
  update public.santa_games set drawn_at=now() where id=p_game;
end $$;

create or replace function public.santa_handle_departure(p_game uuid,p_user uuid,p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.santa_games; ids uuid[]; n int; outgoing uuid; incoming uuid;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can handle a participant leaving'; end if;
  if p_action is null or p_action not in ('keep','skip','redraw') then raise exception 'Choose keep, skip or redraw'; end if;
  select * into s from public.santa_games where id=p_game for update;
  if s.deleting or s.drawn_at is null or s.reveal_at<=now() then raise exception 'Only an unrevealed active draw can be changed'; end if;
  if not exists(select 1 from public.santa_players where game_id=p_game and user_id=p_user and status<>'active') then raise exception 'Remove or wait for the participant to leave first'; end if;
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
    update public.santa_games set assignment_revision=assignment_revision+1 where id=p_game;
    return;
  end if;
  select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=s.current_round;
  n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'At least 3 active players are needed to redraw'; end if;
  delete from public.santa_pairs where game_id=p_game and round_no=s.current_round;
  insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,s.current_round,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
  update public.santa_games set assignment_revision=assignment_revision+1,draw_needs_repair=false where id=p_game;
end $$;

-- Status is authoritative even when client clock is wrong or a window expires without traffic.
drop function public.santa_status(uuid);
create function public.santa_status(p_game uuid)
returns table(revealed boolean,server_now timestamptz,current_round integer,draw_status text,join_open boolean,join_until timestamptz,pending_requests integer,my_request_status text,assignment_revision integer)
language sql stable security definer set search_path='' as $$
 select private.santa_revealed(p_game),now(),s.current_round,
 case when s.drawn_at is null then 'not_started' when now()>=s.reveal_at then 'completed' else 'in_progress' end,
 coalesce(s.join_open and s.join_until>now() and s.reveal_at>now(),false),s.join_until,
 (select count(*)::int from public.santa_join_requests r where r.game_id=p_game and r.status='pending' and s.join_open and s.join_until>now() and s.reveal_at>now()),
 (select case when r.status='pending' and not coalesce(s.join_open and s.join_until>now() and s.reveal_at>now(),false) then 'rejected' else r.status end from public.santa_join_requests r where r.game_id=p_game and r.user_id=private.current_user_id()),s.assignment_revision
 from public.santa_games s where s.id=p_game and (private.santa_is_host(p_game) or private.santa_is_player(p_game) or private.santa_has_request(p_game))
$$;

revoke all on function public.santa_status(uuid) from public,anon;
grant execute on function public.santa_status(uuid) to authenticated;

-- Before a participant account is removed, splice their incoming/outgoing edges in the current
-- unrevealed draw. If no valid splice is possible, flag the room rather than invent a self-match.
create function private.santa_repair_deleted_member() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.santa_games; incoming uuid; outgoing uuid;
begin
 for s in select g.* from public.santa_games g where g.host_id<>old.id and exists(select 1 from public.santa_pairs p where p.game_id=g.id and p.round_no=g.current_round and (p.giver_id=old.id or p.receiver_id=old.id)) order by g.id for update loop
   if s.drawn_at is not null and s.reveal_at>now() then
     select giver_id into incoming from public.santa_pairs where game_id=s.id and round_no=s.current_round and receiver_id=old.id;
     select receiver_id into outgoing from public.santa_pairs where game_id=s.id and round_no=s.current_round and giver_id=old.id;
     delete from public.santa_pairs where game_id=s.id and round_no=s.current_round and (giver_id=old.id or receiver_id=old.id);
     if incoming is not null and outgoing is not null and incoming<>outgoing then
       insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) values(s.id,s.current_round,incoming,outgoing);
       update public.santa_games set assignment_revision=assignment_revision+1 where id=s.id;
     else update public.santa_games set assignment_revision=assignment_revision+1,draw_needs_repair=true where id=s.id; end if;
   end if;
 end loop;
 return old;
end $$;
create trigger santa_repair_deleted_member before delete on public.users for each row execute function private.santa_repair_deleted_member();
revoke all on function private.santa_repair_deleted_member() from public,anon,authenticated;

-- Previous rounds are already revealed; only the host or an active participant from that round
-- receives its pairs. Names are resolved from the room roster, not exposed to requesters.
create function public.santa_round_history(p_game uuid) returns table(round_no integer,giver_id uuid,receiver_id uuid)
language sql stable security invoker set search_path='' as $$
 select p.round_no,p.giver_id,p.receiver_id from public.santa_pairs p join public.santa_games g on g.id=p.game_id
 where p.game_id=p_game and p.round_no<g.current_round order by p.round_no desc,p.giver_id
$$;
revoke all on function public.santa_round_history(uuid) from public,anon;
grant execute on function public.santa_round_history(uuid) to authenticated;

-- Freeze writes before obtaining the authoritative storage manifest. Storage bytes are removed
-- using the Storage API, never by deleting storage.objects metadata directly.
create function private.santa_upload_allowed(g uuid) returns boolean language plpgsql volatile security definer set search_path='' as $$
declare allowed boolean;
begin
 select not deleting into allowed from public.santa_games where id=g for share;
 return coalesce(allowed,false) and private.santa_is_player(g) and private.santa_revealed(g);
end $$;
revoke all on function private.santa_upload_allowed(uuid) from public,anon;
grant execute on function private.santa_upload_allowed(uuid) to authenticated;
drop policy santa_files_add on storage.objects;
create policy santa_files_add on storage.objects for insert to authenticated with check(bucket_id='santa-media' and (storage.foldername(name))[2]=auth.uid()::text and private.santa_upload_allowed(private.santa_folder_game(name)));
drop policy santa_media_add on public.santa_media;
create policy santa_media_add on public.santa_media for insert to authenticated with check(user_id=private.current_user_id() and private.santa_upload_allowed(game_id) and round_no=(select current_round from public.santa_games where id=game_id) and path like game_id::text||'/'||auth.uid()::text||'/%');
create function public.santa_prepare_delete(p_game uuid) returns text[] language plpgsql security definer set search_path='' as $$
begin
 if not private.santa_is_host(p_game) then raise exception 'Only the host can delete the game'; end if;
 update public.santa_games set deleting=true,join_open=false where id=p_game;
 return coalesce((select array_agg(name order by name) from storage.objects where bucket_id='santa-media' and name like p_game::text||'/%'),'{}'::text[]);
end $$;
create or replace function public.santa_delete(p_game uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.santa_is_host(p_game) then raise exception 'Only the host can delete the game'; end if;
 perform 1 from public.santa_games where id=p_game for update;
 if exists(select 1 from storage.objects where bucket_id='santa-media' and name like p_game::text||'/%') then raise exception 'Remove all game files before deleting the room'; end if;
 delete from public.santa_games where id=p_game;
end $$;
revoke all on function public.santa_prepare_delete(uuid) from public,anon;
grant execute on function public.santa_prepare_delete(uuid) to authenticated;

-- Historical gifts and votes are visible only to members who were in that round.
drop policy santa_media_read on public.santa_media;
create policy santa_media_read on public.santa_media for select to authenticated using (private.santa_is_host(game_id) or private.santa_round_member(game_id,round_no));
drop policy santa_votes_read on public.santa_votes;
create policy santa_votes_read on public.santa_votes for select to authenticated using (private.santa_is_host(game_id) or private.santa_round_member(game_id,round_no));
create function private.santa_file_readable(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select private.santa_is_host(private.santa_folder_game(p_path)) or
   (private.santa_is_player(private.santa_folder_game(p_path)) and
     (split_part(p_path,'/',2)=auth.uid()::text or exists(select 1 from public.santa_media m where m.path=p_path and private.santa_round_member(m.game_id,m.round_no))))
$$;
revoke all on function private.santa_file_readable(text) from public,anon;
grant execute on function private.santa_file_readable(text) to authenticated;
drop policy santa_files_read on storage.objects;
create policy santa_files_read on storage.objects for select to authenticated using(bucket_id='santa-media' and private.santa_file_readable(name));

-- A deletion in progress cannot be disrupted by other draw-control actions.
create or replace function public.santa_set_reveal(p_game uuid,p_reveal_at timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare s public.santa_games;
begin
 if not private.santa_is_host(p_game) then raise exception 'Only the host can change the reveal time'; end if;
 select * into s from public.santa_games where id=p_game for update;
 if s.deleting then raise exception 'Room unavailable'; end if;
 if private.santa_revealed(p_game) then raise exception 'Santas are already revealed'; end if;
 if p_reveal_at is null or p_reveal_at<now()+interval '1 minute' or p_reveal_at>now()+interval '1 year' then raise exception 'Pick a time in the future (within a year)'; end if;
 update public.santa_games set reveal_at=p_reveal_at,join_until=case when join_until is null then null else least(join_until,p_reveal_at) end where id=p_game;
end $$;

create or replace function public.santa_draw(p_game uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; n int; r int; reveal_time timestamptz;
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can draw'; end if;
  select current_round,reveal_at into r,reveal_time from public.santa_games where id=p_game and drawn_at is null and not deleting for update;
  if not found then raise exception 'Names are already drawn'; end if;
  if reveal_time<now()+interval '10 minutes' then raise exception 'The reveal time is too close to draw'; end if;
  select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=r;
  n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'You need at least 3 players to draw'; end if;
  insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id)
    select p_game,r,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
  update public.santa_games set drawn_at=now() where id=p_game;
end $$;

create or replace function public.santa_vote(p_game uuid,p_category text,p_media bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid:=private.current_user_id(); r int;
begin
  if not private.santa_is_player(p_game) then raise exception 'Only current-round players can vote'; end if;
  if not private.santa_revealed(p_game) then raise exception 'Voting opens after the reveal'; end if;
  select current_round into r from public.santa_games where id=p_game and not deleting for share;
  if not found then raise exception 'Room unavailable'; end if;
  if p_category not in ('funniest','surprise','creative') then raise exception 'Unknown vote category'; end if;
  if not exists(select 1 from public.santa_media m where m.id=p_media and m.game_id=p_game and m.round_no=r) then raise exception 'That post is not in this round'; end if;
  if exists(select 1 from public.santa_media m where m.id=p_media and m.user_id=me) then raise exception 'You cannot vote for your own post'; end if;
  insert into public.santa_votes(game_id,round_no,voter_id,category,media_id) values(p_game,r,me,p_category,p_media)
    on conflict(game_id,round_no,voter_id,category) do update set media_id=excluded.media_id,created_at=now();
end $$;

create or replace function public.santa_leave(p_game uuid,p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid:=private.current_user_id(); who uuid:=coalesce(p_user,private.current_user_id());
begin
  if who<>me and not private.santa_is_host(p_game) then raise exception 'Only the host can remove someone'; end if;
  perform 1 from public.santa_games where id=p_game and not deleting for update;
  if not found then raise exception 'Room not found'; end if;
  update public.santa_players set status=case when who=me then 'left' else 'removed' end,can_rejoin=false
    where game_id=p_game and user_id=who and status='active';
end $$;

create or replace function public.santa_allow_rejoin(p_game uuid,p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.santa_is_host(p_game) then raise exception 'Only the host can allow someone back'; end if;
  perform 1 from public.santa_games where id=p_game and not deleting for update;
  if not found then raise exception 'Room not found'; end if;
  update public.santa_players set can_rejoin=true where game_id=p_game and user_id=p_user and status='removed';
  if not found then raise exception 'That removed participant is not in this room'; end if;
end $$;

create function public.santa_repair_draw(p_game uuid) returns void language plpgsql security definer set search_path='' as $$
declare s public.santa_games; ids uuid[]; n int;
begin
 if not private.santa_is_host(p_game) then raise exception 'Only the host can repair a draw'; end if;
 select * into s from public.santa_games where id=p_game for update;
 if s.deleting or not s.draw_needs_repair or s.drawn_at is null or s.reveal_at<=now() then raise exception 'This draw cannot be repaired'; end if;
 select array_agg(user_id order by random()) into ids from public.santa_players where game_id=p_game and status='active' and joined_round<=s.current_round;
 n:=coalesce(array_length(ids,1),0); if n<3 then raise exception 'At least 3 active players are required'; end if;
 delete from public.santa_pairs where game_id=p_game and round_no=s.current_round;
 insert into public.santa_pairs(game_id,round_no,giver_id,receiver_id) select p_game,s.current_round,ids[i],ids[(i%n)+1] from generate_series(1,n) i;
 update public.santa_games set assignment_revision=assignment_revision+1,draw_needs_repair=false where id=p_game;
end $$;
revoke all on function public.santa_repair_draw(uuid) from public,anon;
grant execute on function public.santa_repair_draw(uuid) to authenticated;
