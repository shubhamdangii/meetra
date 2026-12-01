-- Seat requests (owner, 2 Dec 2026)
-- 1) FIFO waiting list: when an event's confirmed seats + earlier pending requests fill it, later requests wait in the
--    order they came (first in, first out). When a seat frees up, the first one in line goes back to "pending" and is told.
--    Admins only approve or decline; the queue moves itself.
-- 2) Expired: a request still pending / waiting when the event starts is closed automatically (existing job), the member
--    gets "Sorry, better luck next time", and nobody can change it any more.
-- 3) admin_all_requests returns "expired" so the admin page can show them in their own section.
-- Rollback: re-run plan_request_rules + notify_member_seat + admin_all_requests from 20261125030000 / 20261121000000;
--           drop the triggers plan_requests_queue and plan_requests_expired_lock and their functions.

CREATE OR REPLACE FUNCTION private.plan_request_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare team boolean := auth.uid() is null or private.can_manage_plan(new.plan_ref)
  or coalesce(current_setting('meetra.queue', true), '') = '1'   -- the FIFO queue (private.rebalance_waitlist) moves requests
  or (coalesce(current_setting('meetra.door', true), '') = '1' and tg_op = 'UPDATE' and private.is_plan_host(new.plan_ref)
      and old.status in ('approved', 'attended') and new.status in ('approved', 'attended'));
begin
  if not team then
    if tg_op = 'INSERT' then
      if new.status not in ('pending', 'waitlisted') or new.decided_at is not null then
        raise exception 'New requests must be pending or on the waiting list' using errcode = 'check_violation';
      end if;
    else
      if new.plan_ref <> old.plan_ref or new.user_id <> old.user_id or new.decided_at is distinct from old.decided_at then
        raise exception 'You can only cancel or re-send your own request' using errcode = 'insufficient_privilege';
      end if;
      if new.status <> old.status
         and not (new.status = 'cancelled'
                  or (old.status = 'cancelled' and new.status in ('pending', 'waitlisted'))) then
        raise exception 'Only the minglos team can approve or decline' using errcode = 'insufficient_privilege';
      end if;
      if old.status = 'attended' then
        raise exception 'This plan is already checked in' using errcode = 'insufficient_privilege';
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.plan_ref <> old.plan_ref then
    raise exception 'A request cannot move to another plan' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE' and new.status <> old.status and new.status in ('approved', 'declined', 'waitlisted') and team
     and not (old.status = 'attended' and new.status = 'approved') then
    new.decided_at := now();
  end if;
  return new;
end $function$;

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
      'A seat may open at ' || t || '. The team will confirm you soon.', link);
  elsif new.status = 'declined' then
    perform private.notify(new.user_id, 'seat_declined', 'Not this time',
      'We couldn''t fit you into ' || t || case when new.paid_at is not null then '. Your payment is being refunded.' else '.' end, '/events/');
  elsif new.status = 'attended' then
    perform private.notify(new.user_id, 'checked_in', '✅ You''re checked in', 'Welcome to ' || t || '! Have the best time.', link);
  end if;
  return new;
end $function$;

create or replace function private.rebalance_waitlist(p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare cap int; free int; full_now boolean := false; r record;
begin
  select seats into cap from private.plan_price(p_ref);
  if cap is null or private.plan_started(p_ref) then return; end if;
  select cap - coalesce(sum(party_size), 0) into free from public.plan_requests where plan_ref = p_ref and status in ('approved', 'attended');
  perform set_config('meetra.queue', '1', true);
  for r in select id, party_size, status from public.plan_requests
           where plan_ref = p_ref and status in ('pending', 'waitlisted') order by created_at, id loop
    if not full_now and r.party_size <= free then
      free := free - r.party_size;
      if r.status = 'waitlisted' then update public.plan_requests set status = 'pending' where id = r.id; end if;
    else
      full_now := true;   -- strict first in, first out: once one doesn't fit, everyone after them waits too
      if r.status = 'pending' then update public.plan_requests set status = 'waitlisted' where id = r.id; end if;
    end if;
  end loop;
  perform set_config('meetra.queue', '', true);
end $$;

create or replace function private.queue_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;   -- moves made by the queue itself don't start it again
  perform private.rebalance_waitlist(coalesce(new.plan_ref, old.plan_ref));
  return null;
end $$;
drop trigger if exists plan_requests_queue on public.plan_requests;
create trigger plan_requests_queue after insert or update of status, party_size on public.plan_requests
  for each row execute function private.queue_after_change();

create or replace function private.expired_request_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.auto_closed_at is not null and old.status = 'declined' and new.status is distinct from old.status then
    raise exception 'This request expired when the event started. It can''t be changed.' using errcode = 'check_violation';
  end if;
  if new.status in ('approved', 'waitlisted') and old.status in ('pending', 'waitlisted') and new.status <> old.status
     and coalesce(current_setting('meetra.queue', true), '') <> '1' and private.plan_started(new.plan_ref) then
    raise exception 'This event has already started, so this request has expired.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists plan_requests_expired_lock on public.plan_requests;
create trigger plan_requests_expired_lock before update of status on public.plan_requests
  for each row execute function private.expired_request_lock();

drop function if exists public.admin_all_requests(date, date);
CREATE OR REPLACE FUNCTION public.admin_all_requests(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS TABLE(request_id bigint, plan_ref text, plan_date date, city_slug text, display_name text, full_name text, avatar_url text, phone text, instagram_url text, linkedin_url text, occupation text, profile_score smallint, phone_verified boolean, email_verified boolean, status text, party_size smallint, icebreaker text, requested_at timestamp with time zone, decided_at timestamp with time zone, paid_amount integer, paid_at timestamp with time zone, refund_status text, expired boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_team() then raise exception 'Team only' using errcode = 'insufficient_privilege'; end if;
  return query
  select r.id, r.plan_ref, d.day, coalesce(cp.city_slug, private.plan_city(r.plan_ref)), u.display_name, p.full_name, u.avatar_url, p.phone,
         p.instagram_url, p.linkedin_url, u.occupation, u.profile_score, p.phone_verified_at is not null, p.email_verified_at is not null,
         r.status, r.party_size, r.icebreaker, r.created_at, r.decided_at, r.paid_amount, r.paid_at, r.refund_status,
         (r.auto_closed_at is not null and r.status = 'declined')
  from public.plan_requests r
  join public.users u on u.id = r.user_id
  left join public.user_private p on p.user_id = u.id
  left join public.custom_plans cp on cp.plan_ref = r.plan_ref
  cross join lateral (select coalesce(cp.starts_on, to_date(substring(r.plan_ref from '([0-9]{8})$'), 'YYYYMMDD')) as day) d
  where private.can_manage_plan(r.plan_ref)
    and (p_from is null or d.day >= p_from) and (p_to is null or d.day <= p_to)
  order by d.day, (r.status in ('cancelled', 'declined')), u.profile_score desc, r.created_at
  limit 2000;
end $function$;
revoke all on function public.admin_all_requests(date, date) from public, anon;
grant execute on function public.admin_all_requests(date, date) to authenticated;
