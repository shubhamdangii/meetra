begin;
set local lock_timeout='3s';
insert into private.game_catalog(game,mode,minimum,cards) values ('housie','housie',2,'[{}]');

alter table private.game_rooms add column directory_id uuid not null default gen_random_uuid() unique,
  add column listed boolean not null default false;
create table private.game_join_requests (
  code text references private.game_rooms on delete cascade,
  player uuid not null, status text not null default 'pending' check(status in ('pending','approved','declined')),
  created_at timestamptz not null default now(), primary key(code,player)
);
alter table private.game_join_requests enable row level security;
revoke all on private.game_join_requests from public,anon,authenticated;

create function public.live_game_rooms() returns table(id uuid,game text,phase text,people int,my_status text,approved_code text)
language sql stable security definer set search_path='' as $$
  select r.directory_id,r.game,r.phase,(select count(*)::int from private.game_players p where p.code=r.code),
    case when m.player is not null then 'member' else j.status end,
    case when m.player is not null or j.status='approved' then r.code end
  from private.game_rooms r
  left join private.game_join_requests j on j.code=r.code and j.player=private.current_user_id()
  left join private.game_players m on m.code=r.code and m.player=private.current_user_id()
  where private.current_user_id() is not null and r.expires>now() and r.phase<>'finished' and r.listed
  and exists(select from private.game_players h where h.code=r.code and h.player=r.host_id and h.seen_at>now()-interval '90 seconds')
  order by r.expires desc limit 40
$$;

create function public.request_game_join(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r private.game_rooms; me uuid:=private.current_user_id();
begin
  if me is null then raise exception 'Log in to play.'; end if;
  select * into r from private.game_rooms where directory_id=p_id and listed and expires>now() and phase<>'finished' for update;
  if not found then raise exception 'This room is no longer listed.'; end if;
  if exists(select from private.game_players where code=r.code and player=me) then return; end if;
  if (select count(*) from private.game_join_requests where code=r.code)>=100 then raise exception 'This room has reached its request limit.'; end if;
  insert into private.game_join_requests(code,player) values(r.code,me) on conflict do nothing;
end $$;

create function public.game_host_directory(p_code text,p_public boolean default null,p_player uuid default null,p_allow boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.game_rooms; result jsonb;
begin
  select * into r from private.game_rooms where code=p_code and host_id=private.current_user_id() and expires>now() for update;
  if not found then raise exception 'Only the room host can manage access.'; end if;
  if p_public is not null then
    update private.game_rooms set listed=p_public where code=p_code returning * into r;
  end if;
  if p_player is not null and p_allow is not null then
    if p_allow and r.phase<>'lobby' then raise exception 'Reopen the lobby before admitting new players.'; end if;
    if p_allow and (select count(*) from private.game_players where code=p_code)>=30 then raise exception 'The room is full.'; end if;
    update private.game_join_requests set status=case when p_allow then 'approved' else 'declined' end
      where code=p_code and player=p_player and status='pending';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',j.player,'name',case when u.display_name like '%@%' then 'Player' else coalesce(nullif(left(u.display_name,40),''),'Player') end)
    order by j.created_at),'[]') into result from private.game_join_requests j join public.users u on u.id=j.player
    where j.code=p_code and j.status='pending';
  return jsonb_build_object('listed',r.listed,'requests',result);
end $$;

create table private.housie_calls (
  code text primary key references private.game_rooms on delete cascade,
  pool int[] not null, called int[] not null default '{}'
);
create table private.housie_tickets (
  code text not null, player uuid not null, ticket jsonb not null,
  primary key(code,player), foreign key(code,player) references private.game_players(code,player) on delete cascade
);
create table private.housie_claims (
  code text references private.game_rooms on delete cascade, player uuid not null, pattern text not null,
  status text not null check(status in('pending','verified','declined')), paper boolean not null,
  primary key(code,player,pattern)
);
alter table private.housie_calls enable row level security;
alter table private.housie_tickets enable row level security;
alter table private.housie_claims enable row level security;
revoke all on private.housie_calls,private.housie_tickets,private.housie_claims from public,anon,authenticated;

create function private.new_housie_ticket() returns jsonb
language sql volatile set search_path='' as $$
  with cols as (select array_agg(i order by random()) as c from generate_series(0,8) i),
  slots as (
    select r,s.col from cols cross join generate_series(0,2) r cross join lateral
      (select c[i] col from generate_series(1,9) i order by (i between 1+r*3 and 3+r*3) desc, random() limit 5) s
  ), ranks as (select r,col,row_number() over(partition by col order by r) as pos from slots),
  numbers as (select col,n,row_number() over(partition by col order by n) pos from (
    select col,n from generate_series(0,8) col cross join lateral
      (select n from generate_series(case when col=0 then 1 else col*10 end,
        case when col=8 then 90 else col*10+9 end) n order by random() limit 3) picked) p)
  select jsonb_agg(row_numbers order by r) from (
    select grid.r,jsonb_agg(n.n order by grid.col) row_numbers from (
      select r,col from generate_series(0,2) r cross join generate_series(0,8) col
    ) grid left join ranks s on s.r=grid.r and s.col=grid.col
    left join numbers n on n.col=grid.col and n.pos=s.pos group by grid.r) rows
$$;
revoke all on function private.new_housie_ticket() from public,anon,authenticated;

create function private.reset_housie_room() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from private.housie_calls where code=new.code;
  delete from private.housie_tickets where code=new.code;
  delete from private.housie_claims where code=new.code;
  return null;
end $$;
revoke all on function private.reset_housie_room() from public,anon,authenticated;
create trigger reset_housie_room after update of phase on private.game_rooms
for each row when(old.phase is distinct from new.phase and new.phase='lobby' and new.game='housie')
execute function private.reset_housie_room();

create function public.housie_room(p_code text,p_action text default 'view',p_pattern text default null,
  p_player uuid default null,p_paper boolean default false,p_next int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.game_rooms; me uuid:=private.current_user_id(); board private.housie_calls;
  mine jsonb; row_index int; required int; matches int;
begin
  if not private.in_game_room(p_code) then raise exception 'Join the room to play.'; end if;
  select * into r from private.game_rooms where code=p_code and game='housie' and expires>now() for update;
  if not found or not private.in_game_room(p_code) then raise exception 'Housie room unavailable.'; end if;
  if p_action not in ('view','call','claim','accept','decline') then raise exception 'Choose a Housie action.'; end if;
  if p_action in ('call','accept','decline') and r.host_id<>me then raise exception 'Only the host can do that.'; end if;
  if p_action<>'view' and r.phase<>'play' then raise exception 'Start Housie first.'; end if;
  if r.phase<>'lobby' then
    insert into private.housie_calls(code,pool) select p_code,array_agg(n order by random()) from generate_series(1,90) n on conflict do nothing;
    select * into board from private.housie_calls where code=p_code;
    select t.ticket into mine from private.housie_tickets t where code=p_code and player=me;
    if not found then
      insert into private.housie_tickets values(p_code,me,private.new_housie_ticket()) returning ticket into mine;
    end if;
  end if;
  if p_action='call' then
    if p_next is distinct from cardinality(board.called) then raise exception 'The caller has moved on. Check the latest number.'; end if;
    if p_next>=90 then raise exception 'All 90 numbers were called.'; end if;
    update private.housie_calls set called=array_append(called,pool[p_next+1]) where code=p_code returning * into board;
  elsif p_action='claim' then
    if p_pattern is null or p_pattern not in ('Early Five','Top Line','Middle Line','Bottom Line','Full House') then raise exception 'Choose a valid claim.'; end if;
    if cardinality(board.called)=0 then raise exception 'Wait until the caller draws a number.'; end if;
    if not coalesce(p_paper,false) then
      row_index:=array_position(array['Top Line','Middle Line','Bottom Line'],p_pattern)-1;
      required:=case when p_pattern='Full House' then 15 else 5 end;
      select count(*) into matches from jsonb_array_elements(
        case when row_index is null then jsonb_path_query_array(mine,'$[*][*]') else mine->row_index end
      ) n where (n #>> '{}')::int=any(board.called);
      if matches<required then raise exception 'The called numbers do not complete this pattern yet.'; end if;
    end if;
    insert into private.housie_claims values(p_code,me,p_pattern,case when p_paper then 'pending' else 'verified' end,coalesce(p_paper,false))
      on conflict(code,player,pattern) do update set status=excluded.status,paper=excluded.paper where private.housie_claims.status='declined';
  elsif p_action in ('accept','decline') then
    update private.housie_claims set status=case when p_action='accept' then 'verified' else 'declined' end
      where code=p_code and player=p_player and pattern=p_pattern and status='pending' and paper;
  end if;
  if p_action<>'view' then update private.game_rooms set revision=revision+1 where code=p_code; end if;
  return jsonb_build_object('called',coalesce(board.called,'{}'),'ticket',mine,'claims',coalesce((
    select jsonb_agg(jsonb_build_object('player',c.player,'name',p.name,'pattern',c.pattern,'status',c.status,'paper',c.paper))
    from private.housie_claims c join private.game_players p using(code,player)
    where c.code=p_code and (c.status='verified' or me=c.player or me=r.host_id)),'[]'));
end $$;
revoke all on function public.live_game_rooms(),public.request_game_join(uuid),public.game_host_directory(text,boolean,uuid,boolean),
  public.housie_room(text,text,text,uuid,boolean,int) from public,anon;
grant execute on function public.live_game_rooms(),public.request_game_join(uuid),public.game_host_directory(text,boolean,uuid,boolean),
  public.housie_room(text,text,text,uuid,boolean,int) to authenticated;
commit;
