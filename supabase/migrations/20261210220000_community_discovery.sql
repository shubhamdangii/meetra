-- Private explicit member interests; never infer or expose personal traits to other members.
create table private.member_tribes (
 user_id uuid primary key references public.users(id) on delete cascade,
 tribes text[] not null default '{}',
 saved_alerts boolean not null default true,
 constraint valid_tribes check (tribes <@ array['introverts','night-owls','fitness','foodies','board-games','new-city','creative']::text[] and cardinality(tribes)<=7 and array_position(tribes,null) is null)
);
alter table private.member_tribes enable row level security;
revoke all on private.member_tribes from public,anon,authenticated;
create function public.my_tribes() returns text[] language sql stable security definer set search_path='' as $$
 select coalesce((select tribes from private.member_tribes where user_id=private.current_user_id()),'{}'::text[])
$$;
create function public.save_my_tribes(p_tribes text[]) returns text[] language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id(); v text[];
begin
 if uid is null or not exists(select 1 from public.users where id=uid and not is_banned) then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_tribes is null or cardinality(p_tribes)>7 or array_position(p_tribes,null) is not null or not (p_tribes <@ array['introverts','night-owls','fitness','foodies','board-games','new-city','creative']::text[]) then raise exception 'Invalid interests' using errcode='23514'; end if;
 select coalesce(array_agg(distinct t order by t),'{}'::text[]) into v from unnest(p_tribes) t;
 insert into private.member_tribes(user_id,tribes) values(uid,v) on conflict(user_id) do update set tribes=excluded.tribes;
 return v;
end $$;
revoke all on function public.my_tribes(),public.save_my_tribes(text[]) from public,anon;
grant execute on function public.my_tribes(),public.save_my_tribes(text[]) to authenticated;

create function public.my_saved_alert_preference() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select saved_alerts from private.member_tribes where user_id=private.current_user_id()),true)
$$;
create function public.set_saved_alert_preference(p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id();
begin
 if uid is null or p_enabled is null or not exists(select 1 from public.users where id=uid and not is_banned) then raise exception 'Sign in first' using errcode='42501'; end if;
 insert into private.member_tribes(user_id,saved_alerts) values(uid,p_enabled) on conflict(user_id) do update set saved_alerts=excluded.saved_alerts;
 return p_enabled;
end $$;
revoke all on function public.my_saved_alert_preference(),public.set_saved_alert_preference(boolean) from public,anon;
grant execute on function public.my_saved_alert_preference(),public.set_saved_alert_preference(boolean) to authenticated;

-- Existing reservations are grandfathered; new or reopened solo-only requests must be single-seat.
create function private.guard_solo_party() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.party_size<=1 then return new; end if;
 if tg_op='UPDATE' then
   if new.party_size=old.party_size and new.plan_ref=old.plan_ref and not (old.status='cancelled' and new.status in ('pending','waitlisted')) then return new; end if;
 end if;
 if exists(select 1 from public.custom_plans p where p.plan_ref=new.plan_ref and exists(select 1 from unnest(p.tags) t where lower(btrim(t))='come alone club')) then
  raise exception 'Come Alone Club is one seat per booking' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function private.guard_solo_party() from public,anon,authenticated;
create trigger plan_requests_solo_party before insert or update of party_size,plan_ref,status on public.plan_requests for each row execute function private.guard_solo_party();

-- Cancellation feedback is optional and limited to non-sensitive predefined reasons.
alter table public.plan_requests add column cancellation_reason text
 check(cancellation_reason in ('schedule','personal','transport','changed_mind','other'));
grant update(cancellation_reason) on public.plan_requests to authenticated;
create function private.guard_cancellation_reason() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status in ('pending','waitlisted') and old.status='cancelled' then new.cancellation_reason:=null;
 elsif new.cancellation_reason is distinct from old.cancellation_reason
   and not (new.status='cancelled' and old.status in ('pending','waitlisted','approved')) then
   raise exception 'Reason may only be set when cancelling' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function private.guard_cancellation_reason() from public,anon,authenticated;
create trigger plan_requests_cancellation_reason before update on public.plan_requests for each row execute function private.guard_cancellation_reason();

-- Per-event opt-in: one notification when a seat becomes available, not a reservation.
create table private.saved_event_watches (
 user_id uuid references public.users(id) on delete cascade,
 plan_ref text not null,
 primary key(user_id,plan_ref)
);
alter table private.saved_event_watches enable row level security;
revoke all on private.saved_event_watches from public,anon,authenticated;
create function public.my_saved_event_watches() returns text[] language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(plan_ref),'{}'::text[]) from private.saved_event_watches where user_id=private.current_user_id()
$$;
create function public.set_saved_event_watch(p_ref text,p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id();
begin
 if uid is null or not exists(select 1 from public.users where id=uid and not is_banned) then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_enabled then
   if not exists(select 1 from public.custom_plans where plan_ref=p_ref and status='approved' and is_active and deleted_at is null and booking_closes_at>now()) then raise exception 'This event is not taking requests' using errcode='23514'; end if;
   perform pg_advisory_xact_lock(hashtextextended(uid::text, 7912));
   if (select count(*) from private.saved_event_watches where user_id=uid)>=100 and not exists(select 1 from private.saved_event_watches where user_id=uid and plan_ref=p_ref) then raise exception 'Watch limit reached'; end if;
   insert into private.saved_event_watches values(uid,p_ref) on conflict do nothing;
 else delete from private.saved_event_watches where user_id=uid and plan_ref=p_ref;
 end if;
 return p_enabled;
end $$;
revoke all on function public.my_saved_event_watches(),public.set_saved_event_watch(text,boolean) from public,anon;
grant execute on function public.my_saved_event_watches(),public.set_saved_event_watch(text,boolean) to authenticated;

create function private.notify_saved_seat_open(p_ref text,p_before integer) returns void language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; n integer; w record;
begin
 select * into e from public.custom_plans where plan_ref=p_ref;
 if not found or e.status<>'approved' or not e.is_active or e.deleted_at is not null or e.booking_closes_at<=now() then return; end if;
 n:=private.confirmed_event_seats(p_ref);
 if p_before<e.seats or n>=e.seats then return; end if;
 -- Waitlisted/pending requests have priority. Do not advertise seats which the queue already needs.
 if n+coalesce((select sum(party_size) from public.plan_requests where plan_ref=p_ref and status in ('pending','waitlisted')),0)>=e.seats then return; end if;
 for w in delete from private.saved_event_watches where plan_ref=p_ref returning user_id loop
   if exists(select 1 from public.users where id=w.user_id and not is_banned) and not exists(select 1 from private.member_tribes where user_id=w.user_id and not saved_alerts) and not exists(select 1 from public.plan_requests where plan_ref=p_ref and user_id=w.user_id and status in ('pending','waitlisted','approved','attended')) then
     perform private.notify(w.user_id,'saved_seat_available','A seat opened on a saved plan',e.title || ' may have availability. Request a seat if you are still interested; approval is required.','/event/?id='||p_ref);
   end if;
 end loop;
end $$;
create function private.saved_seat_release() returns trigger language plpgsql security definer set search_path='' as $$
declare released integer;
begin
 if old.status not in ('approved','attended') then return new; end if;
 released:=old.party_size-case when new.status in ('approved','attended') then new.party_size else 0 end;
 if released>0 then perform private.notify_saved_seat_open(new.plan_ref,private.confirmed_event_seats(new.plan_ref)+released); end if;
 return new;
exception when others then
 raise warning 'Optional seat-opening notification could not be generated';
 return new;
end $$;
revoke all on function private.notify_saved_seat_open(text,integer),private.saved_seat_release() from public,anon,authenticated;
create trigger zz_saved_seat_release after update of status,party_size on public.plan_requests for each row execute function private.saved_seat_release();

create policy saved_event_notification_read on public.admin_notifications for select to authenticated
 using(user_id=private.current_user_id() and kind='saved_seat_available');
create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.admin_notifications set read_at=now()
 where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
 and (kind in ('admin_security','attendance_reminder','host_seat_review','host_seat_reminder','host_assigned','host_removed',
 'seat_requested','seat_updated','seat_approved','seat_waitlisted','seat_expired','seat_next','seat_declined','checked_in','host_announced','event_moved',
 'host_app_shortlisted','host_app_call_scheduled','host_app_trial','host_app_approved','host_app_rejected','host_app_call_updated','saved_seat_available') or private.is_team());
end $$;

-- Personal chat blocking: hides blocked senders' messages from the blocker, without
-- giving anyone power to remove other members or hide reports from moderation.
create table private.community_blocks(
 user_id uuid references public.users(id) on delete cascade,
 blocked_id uuid references public.users(id) on delete cascade,
 primary key(user_id,blocked_id), check(user_id<>blocked_id)
);
alter table private.community_blocks enable row level security;
revoke all on private.community_blocks from public,anon,authenticated;
create function private.community_sender_visible(p_sender uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from private.community_blocks where user_id=private.current_user_id() and blocked_id=p_sender)
$$;
revoke all on function private.community_sender_visible(uuid) from public,anon;
grant execute on function private.community_sender_visible(uuid) to authenticated;
create policy community_block_filter on public.community_messages as restrictive for select to authenticated
 using(private.community_sender_visible(sender_id));
create function public.my_community_blocks() returns uuid[] language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(blocked_id),'{}'::uuid[]) from private.community_blocks where user_id=private.current_user_id()
$$;
create function public.set_community_block(p_ref text,p_member uuid,p_block boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id();
begin
 if uid is null or p_member is null or p_member=uid or not private.community_access(p_ref) then raise exception 'Chat membership required' using errcode='42501'; end if;
 if p_block then
   if not exists(select 1 from private.community_members(p_ref) where user_id=p_member) then raise exception 'Member unavailable' using errcode='42501'; end if;
   insert into private.community_blocks values(uid,p_member) on conflict do nothing;
 else delete from private.community_blocks where user_id=uid and blocked_id=p_member;
 end if;
 return p_block;
end $$;
revoke all on function public.my_community_blocks(),public.set_community_block(text,uuid,boolean) from public,anon;
grant execute on function public.my_community_blocks(),public.set_community_block(text,uuid,boolean) to authenticated;

create or replace function public.community_rooms() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(room order by ends_at desc), '[]'::jsonb)
  from (
    select c.ends_at, jsonb_build_object('plan_ref',c.plan_ref,'title',c.title,
      'closes_at',c.ends_at+interval '7 days','can_send',now()<c.ends_at+interval '7 days',
      'unread',(select count(*) from public.community_messages m
        where m.plan_ref=c.plan_ref and m.hidden_at is null
        and m.sender_id is distinct from private.current_user_id() and private.community_sender_visible(m.sender_id)
        and m.id>coalesce((select r.last_id from private.community_reads r
          where r.plan_ref=c.plan_ref and r.user_id=private.current_user_id()),0))) room
    from public.custom_plans c where private.community_access(c.plan_ref)
  ) rooms
$$;

-- A FIFO promotion is an invitation to reconfirm interest, never an automatic
-- approval or charge. Hosts/admins can still approve or reject at any time.
create table private.waitlist_offers(
 request_id bigint primary key,
 user_id uuid not null references public.users(id) on delete cascade,
 expires_at timestamptz not null,
 accepted_at timestamptz,
 expired_at timestamptz
);
alter table private.waitlist_offers enable row level security;
revoke all on private.waitlist_offers from public,anon,authenticated;
create function private.create_waitlist_offer() returns trigger language plpgsql security definer set search_path='' as $$
declare cutoff timestamptz;
begin
 if old.status<>'waitlisted' and old.status<>'pending' and new.status='pending' then
   delete from private.waitlist_offers where request_id=new.id;
 end if;
 if old.status='waitlisted' and new.status='pending' and new.paid_at is null then
   select booking_closes_at into cutoff from public.custom_plans where plan_ref=new.plan_ref and status='approved' and is_active and deleted_at is null;
   if cutoff>now() then
     insert into private.waitlist_offers(request_id,user_id,expires_at) values(new.id,new.user_id,least(now()+interval '2 hours',cutoff))
     on conflict(request_id) do update set expires_at=excluded.expires_at,accepted_at=null,expired_at=null;
   end if;
 end if;
 return new;
end $$;
revoke all on function private.create_waitlist_offer() from public,anon,authenticated;
create trigger aa_waitlist_offer after update of status on public.plan_requests for each row execute function private.create_waitlist_offer();

create function public.my_waitlist_offer(p_request bigint) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('expires_at',o.expires_at,'accepted_at',o.accepted_at,'expired_at',o.expired_at)
 from private.waitlist_offers o join public.plan_requests r on r.id=o.request_id
 where o.request_id=p_request and o.user_id=private.current_user_id() and r.user_id=o.user_id and r.status='pending'
$$;
create function public.accept_waitlist_offer(p_request bigint) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id(); r public.plan_requests%rowtype;
begin
 select * into r from public.plan_requests where id=p_request and user_id=uid for update;
 if not found or r.status<>'pending' or not exists(select 1 from public.users where id=uid and not is_banned) then return false; end if;
 if not exists(select 1 from public.custom_plans where plan_ref=r.plan_ref and is_active and status='approved' and deleted_at is null and booking_closes_at>now()) then return false; end if;
 update private.waitlist_offers set accepted_at=now()
 where request_id=p_request and user_id=uid and expired_at is null and expires_at>now() and accepted_at is null;
 return found or exists(select 1 from private.waitlist_offers where request_id=p_request and user_id=uid and accepted_at is not null and expired_at is null);
end $$;
revoke all on function public.my_waitlist_offer(bigint),public.accept_waitlist_offer(bigint) from public,anon;
grant execute on function public.my_waitlist_offer(bigint),public.accept_waitlist_offer(bigint) to authenticated;

create function private.expire_waitlist_offers() returns void language plpgsql security definer set search_path='' as $$
declare row_id bigint; ref text; r public.plan_requests%rowtype;
begin
 for row_id,ref in select o.request_id,q.plan_ref from private.waitlist_offers o join public.plan_requests q on q.id=o.request_id
    where o.accepted_at is null and o.expired_at is null and o.expires_at<=now() and q.status='pending' and q.paid_at is null order by o.expires_at limit 50
 loop
  -- Same locks/order as booking allocation. Skip an event being reviewed rather than block it.
  if not pg_try_advisory_xact_lock(hashtext('plan:'||ref)) then continue; end if;
  select * into r from public.plan_requests where id=row_id for update skip locked;
  if not found or r.status<>'pending' or r.paid_at is not null then continue; end if;
  update private.waitlist_offers set expired_at=now() where request_id=row_id and accepted_at is null and expired_at is null and expires_at<=now();
  if found then update public.plan_requests set status='declined' where id=row_id and status='pending'; end if;
 end loop;
end $$;
revoke all on function private.expire_waitlist_offers() from public,anon,authenticated;
select cron.schedule('meetra-waitlist-offer-expiry','*/5 * * * *','select private.expire_waitlist_offers()');

CREATE OR REPLACE FUNCTION private.notify_member_seat()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text := private.plan_title(new.plan_ref); link text := '/saved/'; pr record;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into pr from private.plan_price(new.plan_ref);
  if new.status = 'approved' and old.status <> 'attended' then
    if new.paid_at is null and coalesce(pr.price, 1) > 0 and coalesce(pr.price_type, 'reservation') <> 'free' then
      perform private.notify(new.user_id, 'seat_approved', '🎉 A seat is yours! Pay to confirm',
        'You got a seat at ' || t || '. Pay in Your plans to lock it in.', link);
    else
      perform private.notify(new.user_id, 'seat_approved', '🎉 Congrats! Your seat is confirmed',
        'You''re in for ' || t || '. Your door pass is ready in Your plans.', '/ticket/?id=' || new.plan_ref);
    end if;
  elsif new.status = 'waitlisted' then
    perform private.notify(new.user_id, 'seat_waitlisted', '🕒 You''re on the waiting list',
      t || ' is full right now. We''ll tell you the moment a seat opens.', link);
  elsif new.status = 'declined' and new.auto_closed_at is not null then
    perform private.notify(new.user_id, 'seat_expired', '😔 Sorry, better luck next time',
      'Seats for ' || t || ' filled up before we could confirm you. Try another plan, new ones are added every week.'
      || case when new.paid_at is not null then ' Your payment is being refunded.' else '' end, '/events/');
  elsif new.status = 'pending' and old.status = 'waitlisted' then
    perform private.notify(new.user_id, 'seat_next', '🎟 You''re next in line',
      'A seat may open at ' || t || '. Check Your Plans to confirm interest before any invitation expires. The team must still approve your request.', link);
  elsif new.status = 'declined' then
    perform private.notify(new.user_id, 'seat_declined', 'Not this time',
      'We couldn''t fit you into ' || t || case when new.paid_at is not null then '. Your payment is being refunded.' else '.' end, '/events/');
  elsif new.status = 'attended' then
    perform private.notify(new.user_id, 'checked_in', '✅ You''re checked in', 'Welcome to ' || t || '! Have the best time.', link);
  end if;
  return new;
end $function$;
