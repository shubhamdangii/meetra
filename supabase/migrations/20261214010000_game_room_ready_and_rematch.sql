begin;
set local lock_timeout = '3s';

alter table private.game_rooms add column ready_epoch integer not null default 0;
alter table private.game_players add column ready_epoch integer;
-- Preserve old in-room messages; a new match reads only its own epoch.
alter table private.game_rooms add column match_epoch integer not null default 0;
alter table private.game_lines add column match_epoch integer not null default 0;

-- A delayed tap for the previous match must not mark a player ready for the next one.
create function private.advance_game_ready_epoch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.ready_epoch := old.ready_epoch + 1;
  if new.phase = 'lobby' then new.match_epoch := old.match_epoch + 1; end if;
  return new;
end $$;
revoke all on function private.advance_game_ready_epoch() from public, anon, authenticated;

create trigger game_ready_epoch_changed before update of phase on private.game_rooms
for each row when (old.phase is distinct from new.phase and new.phase in ('lobby','finished'))
execute function private.advance_game_ready_epoch();

create function private.stamp_game_message_epoch() returns trigger
language plpgsql set search_path = '' as $$
begin
  select r.match_epoch into new.match_epoch from private.game_rooms r where r.code=new.code;
  return new;
end $$;
revoke all on function private.stamp_game_message_epoch() from public, anon, authenticated;
create trigger game_message_epoch before insert on private.game_lines
for each row execute function private.stamp_game_message_epoch();

create or replace function public.game_room_view(p_code text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare me uuid:=private.current_user_id(); r private.game_rooms; g private.game_catalog; m private.game_players; clues boolean;
begin
  select * into r from private.game_rooms where code=p_code and expires>now();
  select * into m from private.game_players where code=p_code and player=me;
  if r.code is null or m.player is null then raise exception 'Join the room to see it.'; end if;
  select * into g from private.game_catalog where game=r.game;
  update private.game_players set seen_at=clock_timestamp() where code=p_code and player=me and seen_at<clock_timestamp()-interval '20 seconds';
  clues := r.phase='play' and ((g.mode='head' and me<>r.actor) or (g.mode='clue' and me=r.actor));
  return jsonb_build_object('code',r.code,'game',r.game,'mode',g.mode,'min',g.minimum,'host',r.host_id,'me',me,
    'phase',r.phase,'ready_epoch',r.ready_epoch,'round',r.round_no,'revision',r.revision,'actor',r.actor,'result',r.result,'deadline',r.deadline,
    'question',r.card->>'q','options',r.card->'options','hint',case when clues then r.card->>'a' end,
    'avoid',case when clues then r.card->'avoid' end,'secret',m.secret,'insight',m.insight,'partner',m.partner,'sent',m.reply is not null,
    'players',(select jsonb_agg(jsonb_build_object('id',p.player,'name',p.name,'seat',p.seat,'alive',p.alive,'score',p.score,'here',p.seen_at>clock_timestamp()-interval '60 seconds',
      'ready',p.player=r.host_id or coalesce(p.ready_epoch=r.ready_epoch,false)) order by p.seat)
      from private.game_players p where p.code=p_code),
    'lines',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'text',l.body) order by l.id)
      from (select * from private.game_lines where code=p_code and match_epoch=r.match_epoch and round_no=r.round_no and (recipient is null or player=me or recipient=me) order by id desc limit 40) l),'[]'::jsonb));
end $$;

create function public.set_game_room_ready(p_code text, p_epoch integer, p_ready boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := private.current_user_id();
  room private.game_rooms;
begin
  select * into room from private.game_rooms where code=p_code and expires>now() for update;
  if not found or not exists (
    select 1 from private.game_players where code=p_code and player=member_id
  ) then raise exception 'Join the room to play.'; end if;
  if room.phase not in ('lobby','finished') or p_epoch is distinct from room.ready_epoch then
    raise exception 'The lobby changed. Check the latest room.';
  end if;
  if p_ready is null then raise exception 'Choose whether you are ready.'; end if;

  update private.game_players
    set ready_epoch=case when p_ready then room.ready_epoch else null end, seen_at=clock_timestamp()
    where code=p_code and player=member_id
      and ready_epoch is distinct from case when p_ready then room.ready_epoch else null end;
  if found then
    update private.game_rooms set revision=revision+1 where code=p_code;
  end if;
  return public.game_room_view(p_code);
end $$;

-- Reuse the existing start and reset logic, including Housie ticket reset. No new room,
-- relinking players, or partial reset if a concurrent start or departure wins the lock.
create function public.launch_game_room(p_code text, p_revision integer, p_rematch boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := private.current_user_id();
  room private.game_rooms;
  minimum_players integer;
begin
  select * into room from private.game_rooms where code=p_code and expires>now() for update;
  if not found or not exists (
    select 1 from private.game_players where code=p_code and player=member_id
  ) then raise exception 'Join the room to play.'; end if;
  if member_id is distinct from room.host_id then raise exception 'Only the host can do that.'; end if;
  if p_revision is distinct from room.revision then raise exception 'The room changed. Check the latest players.'; end if;
  if p_rematch is null or room.phase <> (case when p_rematch then 'finished' else 'lobby' end) then
    raise exception 'This action is unavailable.';
  end if;

  select minimum into minimum_players from private.game_catalog where game=room.game;
  if (select count(*) from private.game_players where code=p_code) < minimum_players then
    raise exception 'This game needs at least % players.', minimum_players;
  end if;
  if exists (
    select 1 from private.game_players
    where code=p_code and player<>member_id
      and (ready_epoch is distinct from room.ready_epoch or seen_at<=clock_timestamp()-interval '60 seconds')
  ) then raise exception 'Wait for every player to be online and ready.'; end if;

  if p_rematch then
    perform public.game_room_act(p_code,'lobby',room.revision);
    select revision into room.revision from private.game_rooms where code=p_code;
  end if;
  -- The lobby transition advances the message epoch; historical rows are preserved.
  return public.game_room_act(p_code,'start',room.revision);
end $$;

revoke all on function public.set_game_room_ready(text,integer,boolean),
  public.launch_game_room(text,integer,boolean) from public, anon;
grant execute on function public.set_game_room_ready(text,integer,boolean),
  public.launch_game_room(text,integer,boolean) to authenticated;

commit;
