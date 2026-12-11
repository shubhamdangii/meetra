-- Isolated PostgreSQL fixture: real previous cutoff functions, minimal synthetic schema.
create role anon; create role authenticated; create role service_role;
create schema private; create schema auth;
create table public.host_profiles(id bigint primary key, city_slug text, status text, name text, deleted_at timestamptz);
create table public.custom_plans(id bigserial primary key, plan_ref text, starts_on date, city_slug text, title text, area text, price int, price_type text, seats int, status text, starts_at timestamptz, ends_at timestamptz, booking_closes_at timestamptz, deleted_at timestamptz, is_active boolean default true, host_id bigint, host_name text, time_label text, end_label text, approved_at timestamptz, blurb text, steps text[], image_url text);
create table public.plan_requests(id bigserial primary key, plan_ref text, status text, party_size integer, created_at timestamptz, auto_closed_at timestamptz);
create table public.hidden_templates(key text);
create table public.event_locations(plan_id bigint,address text,maps_url text);
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create function private.ist_label(timestamptz) returns text language sql as $$ select 'time'::text $$;
create function private.can_manage_plan(text) returns boolean language sql as $$ select false $$;
create function private.plan_started(text) returns boolean language sql as $$ select false $$;
create function private.event_listable(public.custom_plans) returns boolean language sql as $$ select true $$;
create function private.valid_maps_url(text) returns boolean language sql as $$ select $1 like 'https://maps.app.goo.gl/%' $$;
set check_function_bodies=off;
create function public.admin_approve_seat_request(
  p_id bigint, p_ref text, p_expected_status text, p_party_size integer
) returns table(outcome text, available_seats integer)
language plpgsql security definer set search_path = '' as $$
declare
  r public.plan_requests%rowtype;
  available integer;
begin
  if private.can_manage_plan(p_ref) is not true then
    raise exception 'Team access required for this event.' using errcode = '42501';
  end if;
  perform private.lock_event_seats(p_ref, true);
  select * into r from public.plan_requests where id = p_id and plan_ref = p_ref for update;
  if not found or r.party_size is distinct from p_party_size or r.auto_closed_at is not null
     or r.status not in ('pending', 'waitlisted', 'declined') then
    return query select 'stale'::text, null::integer; return;
  end if;
  if private.plan_started(p_ref) then
    raise exception 'This event has already started.' using errcode = '23514';
  end if;
  select greatest(0, p.seats - private.confirmed_event_seats(p_ref)) into available
    from public.custom_plans p where p.plan_ref = p_ref;
  if not found then
    raise exception 'This event needs a saved seat capacity before approval.' using errcode = '23514';
  end if;
  if r.status is distinct from p_expected_status then
    if p_expected_status = 'pending' and r.status = 'waitlisted' and available < r.party_size then
      return query select 'waitlisted'::text, available;
    else
      return query select 'stale'::text, null::integer;
    end if;
    return;
  end if;
  if r.party_size > available then
    if r.status <> 'waitlisted' then
      update public.plan_requests set status = 'waitlisted' where id = r.id;
    end if;
    return query select 'waitlisted'::text, available;
  else
    update public.plan_requests set status = 'approved' where id = r.id;
    return query select 'approved'::text, available - r.party_size;
  end if;
end $$;
create function public.host_review_seat_request(p_id bigint, p_ref text,
  p_expected_status text, p_party_size integer, p_decision text)
returns table(outcome text, available_seats integer)
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  available integer; target text; previous text;
begin
  if not private.is_plan_host(p_ref) then raise exception 'Assigned host only' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','declined') then
    raise exception 'Invalid decision' using errcode='22023';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  if not found or e.deleted_at is not null or e.status <> 'approved' or not e.is_active then
    raise exception 'Event is not available' using errcode='42501';
  end if;
  perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
    where h.id=e.host_id and u.auth_id=auth.uid() and not u.is_banned
    and h.status='active' and h.deleted_at is null for share of h,u;
  if not found then raise exception 'Assigned host only' using errcode='42501'; end if;
  select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
  if not found or r.user_id=private.current_user_id() or r.auto_closed_at is not null
    or r.status not in ('pending','waitlisted') or r.status is distinct from p_expected_status
    or r.party_size is distinct from p_party_size then
    return query select 'stale'::text,null::integer; return;
  end if;
  if private.plan_started(p_ref) then raise exception 'This event has already started' using errcode='23514'; end if;
  available := greatest(0,e.seats-private.confirmed_event_seats(p_ref));
  target := case when p_decision='approved' and r.party_size>available then 'waitlisted' else p_decision end;
  if target is distinct from r.status then
    previous := current_setting('meetra.host_review',true);
    perform set_config('meetra.host_review',r.id::text,true);
    update public.plan_requests set status=target where id=r.id;
    perform set_config('meetra.host_review',coalesce(previous,''),true);
    if not private.can_manage_plan(p_ref) then
      perform private.log(target,'seat_request',r.id::text,
        'Host seat decision #'||r.id||': '||r.status||' → '||target,
        jsonb_build_object('plan_ref',p_ref,'host_id',e.host_id,'actor_role','host'));
    end if;
  end if;
  return query select target, case when target='approved' then available-r.party_size else available end;
end $$;
create function public.host_seat_requests(p_plan_ref text)
returns table(request_id bigint, display_name text, full_name text, status text,
  party_size smallint, icebreaker text, requested_at timestamptz, decided_at timestamptz,
  expired boolean, paid boolean, refund_status text, response text, can_review boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_plan_host(p_plan_ref) then raise exception 'Assigned host only' using errcode='42501'; end if;
  return query select r.id,u.display_name,case when r.status in ('approved','attended') then p.full_name else null end,r.status,coalesce(ac.party_size,r.party_size),r.icebreaker,r.created_at,r.decided_at,
    r.auto_closed_at is not null,r.paid_at is not null,r.refund_status,
    case when r.status='cancelled' and ac.request_id is not null then 'cancelled'
         when pilot.plan_ref is not null and r.status in ('approved','attended') then
           case when r.reconfirmed_at is not null then 'going' else 'no_reply' end
         else null end,
    (r.status in ('pending','waitlisted') and r.auto_closed_at is null and r.user_id<>private.current_user_id()
      and e.status='approved' and e.is_active and not private.plan_started(p_plan_ref))
  from public.plan_requests r join public.users u on u.id=r.user_id
  join public.custom_plans e on e.plan_ref=r.plan_ref
  left join public.user_private p on p.user_id=u.id
  left join private.attendance_pilot_plans pilot on pilot.plan_ref=r.plan_ref
  left join private.attendance_pilot_cancellations ac on ac.request_id=r.id
  where r.plan_ref=p_plan_ref
  order by (r.status not in ('pending','waitlisted')),r.created_at,r.id;
end $$;
create function public.admin_remind_seat_host(p_ref text) returns text
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; host_uid uuid;
begin
  if not coalesce(private.can_manage_plan(p_ref),false) then raise exception 'Team only' using errcode='42501'; end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  if not found or e.deleted_at is not null or e.status<>'approved' or not e.is_active
    or private.plan_started(p_ref) then return 'unavailable'; end if;
  select h.user_id into host_uid from public.host_profiles h join public.users u on u.id=h.user_id
    where h.id=e.host_id and h.status='active' and h.deleted_at is null and not u.is_banned for share of h;
  if host_uid is null then return 'no_host'; end if;
  if not exists(select 1 from public.plan_requests r where r.plan_ref=p_ref and r.status in ('pending','waitlisted') and r.auto_closed_at is null)
    then return 'no_pending'; end if;
  insert into private.host_seat_reminders as m values(p_ref,e.host_id,now())
    on conflict(plan_ref,host_id) do update set sent_at=excluded.sent_at
    where m.sent_at<=now()-interval '30 minutes';
  if not found then return 'cooldown'; end if;
  perform private.notify(host_uid,'host_seat_reminder','Seat requests need your attention',
    'The Minglos team asks you to review outstanding booking requests in your host desk.','/host/');
  perform private.log('remind','seat_request',p_ref,'Host reminded to review seat requests',jsonb_build_object('host_id',e.host_id));
  return 'sent';
end $$;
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
create or replace function private.rebalance_waitlist(p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare cap int; free int; full_now boolean := false; r record;
begin
  select seats into cap from private.plan_price(p_ref);
  if cap is null or private.plan_started(p_ref) or exists(
    select 1 from public.custom_plans e where e.plan_ref=p_ref
      and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
  ) then return; end if;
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
create or replace function private.expire_requests()
returns int language plpgsql security definer set search_path='' as $$
declare ref text; n int:=0; changed int;
begin
  for ref in select distinct r.plan_ref from public.plan_requests r
    left join public.custom_plans e on e.plan_ref=r.plan_ref
    where r.status in ('pending','waitlisted') and
      (private.plan_started(r.plan_ref) or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at))
  loop
    if not pg_try_advisory_xact_lock(hashtext('plan:'||ref)) then continue; end if;
    update public.plan_requests r set status='declined',auto_closed_at=now()
      where r.plan_ref=ref and r.status in ('pending','waitlisted') and
       (private.plan_started(ref) or exists(select 1 from public.custom_plans e where e.plan_ref=ref
          and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)));
    get diagnostics changed=row_count;
    n:=n+changed;
  end loop;
  return n;
end $$;
create function public.seat_review_availability(p_ref text)
returns table(capacity integer, available_seats integer, review_open boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false)) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  return query select e.seats::integer, greatest(0,e.seats-private.confirmed_event_seats(p_ref)),
    e.status='approved' and e.is_active and e.deleted_at is null
      and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
  from public.custom_plans e where e.plan_ref=p_ref;
end $$;
create or replace function public.review_event_seat_request(p_id bigint,p_ref text,p_expected_status text,
  p_party_size integer,p_decision text,p_reason text default null)
returns table(outcome text,available_seats integer)
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  is_admin boolean; available integer;
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false)) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  is_admin:=coalesce(private.can_manage_plan(p_ref),false);
  if not is_admin then
    perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
      where h.id=e.host_id and u.auth_id=auth.uid() and not u.is_banned
        and h.status='active' and h.deleted_at is null for share of h,u;
    if not found then raise exception 'Assigned host only' using errcode='42501'; end if;
  end if;
  select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
  if not found or r.auto_closed_at is not null or r.status is distinct from p_expected_status
    or r.party_size is distinct from p_party_size or (not is_admin and
      (r.user_id=private.current_user_id() or r.status not in ('pending','waitlisted'))) then
    return query select 'stale'::text,null::integer; return;
  end if;
  available:=greatest(0,e.seats-private.confirmed_event_seats(p_ref));
  if e.deleted_at is not null or e.status<>'approved' or not e.is_active
    or (r.status in ('pending','waitlisted','declined') and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)) then
    return query select 'closed'::text,available; return;
  end if;
  if p_decision='keep' and r.status='waitlisted' then
    return query select 'kept'::text,available; return;
  elsif p_decision='approved' then
    -- A waitlisted party must first be promoted by the FIFO queue.
    if r.status='waitlisted' then return query select 'waitlisted'::text,available; return; end if;
    if is_admin then
      return query select * from public.admin_approve_seat_request(p_id,p_ref,p_expected_status,p_party_size);
    else
      return query select * from public.host_review_seat_request(p_id,p_ref,p_expected_status,p_party_size,p_decision);
    end if;
    -- RETURN QUERY appends rows but does not exit the function.
    return;
  elsif p_decision='declined' and r.status in ('pending','waitlisted','approved') then
    if p_reason is null or p_reason not in ('guest_request','event_requirements','safety','other') then
      raise exception 'Select a decline reason' using errcode='22023';
    end if;
    if is_admin then
      update public.plan_requests set status='declined' where id=r.id;
    else
      perform * from public.host_review_seat_request(p_id,p_ref,p_expected_status,p_party_size,p_decision);
    end if;
    perform private.log('decline_reason','seat_request',r.id::text,'Booking declined',
      jsonb_build_object('plan_ref',p_ref,'reason',p_reason,'actor_role',case when is_admin then 'admin' else 'host' end));
    return query select 'declined'::text, greatest(0,e.seats-private.confirmed_event_seats(p_ref)); return;
  end if;
  return query select 'stale'::text,null::integer;
end $$;
create function private.guard_waitlist_review() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='approved' and old.status in ('pending','waitlisted','declined') then
    if exists(select 1 from public.custom_plans e where e.plan_ref=new.plan_ref
       and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)) then
      raise exception 'Booking review is closed' using errcode='23514';
    end if;
    if old.status='waitlisted' then
      raise exception 'This request must move to pending through the waiting list first' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create function private.rebalance_on_capacity_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.lock_event_seats(new.plan_ref,false);
  if new.is_active and new.status='approved' and new.deleted_at is null
    and now()<least(coalesce(new.booking_closes_at,new.starts_at),new.starts_at) then
    perform private.rebalance_waitlist(new.plan_ref);
  end if;
  return new;
end $$;
create or replace function public.payment_reserve_checkout(p_user uuid, p_ref text, p_request bigint default null, p_party integer default 1, p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype; p public.payments%rowtype; amount_paise bigint;
begin
 if p_request is null then raise exception 'Request a seat and wait for approval before paying'; end if;
 if p_party is null or p_party not between 1 and 2 then raise exception 'Select one or two participants'; end if;
 if not exists(select 1 from public.users where id=p_user and not is_banned) then raise exception 'Account not available'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_ref,0));
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true then raise exception 'This event is not open'; end if;
 if c.starts_at is null then raise exception 'Event time not available'; end if;
 if now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then raise exception 'Booking and payment close one hour before the event'; end if;
 if c.price_type='free' or c.price<=0 then raise exception 'This event is free'; end if;
 select * into r from public.plan_requests where user_id=p_user and plan_ref=p_ref;
 if r.id is distinct from p_request or r.status is distinct from 'approved' or r.paid_at is not null then raise exception 'Seat is not eligible for payment'; end if;
 p_party:=r.party_size;
 amount_paise:=c.price::bigint*100*p_party;
 if amount_paise<=0 or amount_paise>2147483647 then raise exception 'Invalid event price'; end if;
 select * into p from public.payments where user_id=p_user and plan_ref=p_ref
   and (status in ('created','failed') or (status='paid' and request_id is null)) order by id desc limit 1 for update;
 if found then
   if p.amount<>amount_paise or p.party_size<>p_party or p.request_id is distinct from p_request then
     raise exception 'An earlier checkout is still open. Use its original participant selection or contact support';
   end if;
   return to_jsonb(p);
 end if;
 if not exists (select 1 from public.host_profiles h where h.id=c.host_id and h.status='active' and h.deleted_at is null) then raise exception 'Host assignment is pending. Payment will open after a host is assigned'; end if;
 insert into public.payments(user_id,plan_ref,request_id,party_size,icebreaker,amount,rzp_order_id)
 values(p_user,p_ref,p_request,p_party,left(p_ice,300),amount_paise,'pending_'||gen_random_uuid()::text) returning * into p;
 return to_jsonb(p);
end $$;
create or replace function public.payment_finalize_capture(p_order text,p_payment text,p_amount integer,p_currency text,p_meta jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.payments%rowtype; r public.plan_requests%rowtype; c public.custom_plans%rowtype;
 bad boolean:=false; why text; refund bigint; remaining integer;
begin
 select * into p from public.payments where rzp_order_id=p_order;
 if not found then raise exception 'Payment not found'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p.user_id::text||':'||p.plan_ref,0));
 select * into p from public.payments where id=p.id for update;
 if p_amount is null or p_payment is null or p_amount<>p.amount or p_currency<>'INR' or p_currency is null or p_payment !~ '^pay_[A-Za-z0-9]+$' then raise exception 'Payment details do not match'; end if;
 if p.rzp_payment_id is not null and p.rzp_payment_id<>p_payment then raise exception 'Payment identity mismatch'; end if;
 select * into r from public.plan_requests where user_id=p.user_id and plan_ref=p.plan_ref for update;
 if p.status in ('refunded','refund_pending','refund_failed','partially_refunded') then
   select id into refund from public.refunds where payment_id=p.id and status='processing' and sent_at is null order by id limit 1;
   return jsonb_build_object('payment_status',p.status,'request',null,'refund_id',refund);
 end if;
 if p.status='paid' and p.request_id is not null and r.id=p.request_id and r.paid_at is not null then
   return jsonb_build_object('payment_status',p.status,'request',to_jsonb(r));
 end if;
 select * into c from public.custom_plans where plan_ref=p.plan_ref;
 if not exists(select 1 from public.users where id=p.user_id and not is_banned) or c.starts_at is null or c.id is null or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true
   or now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then
   bad:=true; why:='Payment completed after booking closed';
 elsif r.id is not null and r.paid_at is not null and r.status<>'cancelled' then
   bad:=true; why:='Duplicate payment for an existing paid booking';
 elsif p.request_id is not null and (r.id is distinct from p.request_id or r.status<>'approved') then
   bad:=true; why:='Booking was cancelled or changed before payment completed';
 elsif p.request_id is null and r.id is not null and r.status not in ('cancelled','pending','waitlisted') then
   bad:=true; why:='Booking changed before payment completed';
 end if;
 update public.payments set status='paid',rzp_payment_id=p_payment,paid_at=coalesce(paid_at,now()),
   method=left(p_meta->>'method',40),rzp_email=left(p_meta->>'email',200),rzp_contact=left(p_meta->>'contact',40),error_reason=null where id=p.id;
 if not bad then
   if r.id is null then
     insert into public.plan_requests(plan_ref,user_id,party_size,icebreaker,status,paid_at,paid_amount)
       values(p.plan_ref,p.user_id,p.party_size,p.icebreaker,'pending',now(),p.amount) returning * into r;
   else
     update public.plan_requests set party_size=p.party_size,icebreaker=p.icebreaker,
       status=case when status='cancelled' then 'pending' else status end,
       paid_at=now(),paid_amount=p.amount,refund_status=null where id=r.id returning * into r;
   end if;
   update public.payments set request_id=r.id where id=p.id;
   select * into r from public.plan_requests where id=r.id;
   if r.status in ('declined','cancelled') then bad:=true; why:='No seat could be confirmed'; end if;
 end if;
 if bad then
   update public.payments set status='refund_pending',error_reason=why where id=p.id;
   select p.amount-coalesce(sum(amount) filter(where status in ('pending_approval','processing','processed')),0)::int into remaining from public.refunds where payment_id=p.id;
   insert into public.refunds(payment_id,amount,reason,source,status,decided_at)
     select p.id,remaining,why,'auto','processing',now()
     where remaining>0 and not exists(select 1 from public.refunds where payment_id=p.id and status in ('processing','pending_approval','processed'))
     returning id into refund;
   return jsonb_build_object('payment_status','refund_pending','request',null,'refund_id',refund);
 end if;
 return jsonb_build_object('payment_status','paid','request',to_jsonb(r));
end $$;

