-- New event template defaults. No existing event rows are rewritten.
create or replace function private.custom_plan_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare h public.host_profiles%rowtype; clash record; dates_changed boolean;
begin
  if new.starts_at is null or new.ends_at is null then
    raise exception 'Start and end date/time are required' using errcode = 'check_violation';
  end if;
  if new.ends_at <= new.starts_at then
    raise exception 'The end must be after the start' using errcode = 'check_violation';
  end if;
  if new.ends_at - new.starts_at > interval '7 days' then
    raise exception 'An event can last at most 7 days' using errcode = 'check_violation';
  end if;

  -- Preserve stored deadlines on existing rows, only default a new/missing deadline.
  new.booking_closes_at := coalesce(new.booking_closes_at, case when new.price_type = 'free' or new.price = 0 then new.ends_at else new.starts_at - interval '2 hours' end);
  if (tg_op = 'INSERT' or new.booking_closes_at is distinct from old.booking_closes_at
      or new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
      or new.price_type is distinct from old.price_type or new.price is distinct from old.price)
    and new.booking_closes_at > (case when new.price_type = 'free' or new.price = 0 then new.ends_at else new.starts_at end) then
    raise exception 'Booking deadline exceeds the allowed event window' using errcode='23514';
  end if;
  dates_changed := tg_op = 'INSERT'
    or new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.booking_closes_at is distinct from old.booking_closes_at;
  if new.deleted_at is null and new.status <> 'cancelled' and dates_changed and new.starts_at <= now() then
    raise exception 'The start date/time can''t be in the past' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and old.approved_at is not null and new.city_slug <> old.city_slug then
    raise exception 'An approved event can''t move to another city. Cancel it and create a new one.' using errcode = 'check_violation';
  end if;

  if new.host_id is not null then
    select * into h from public.host_profiles where id = new.host_id;
    if not found or h.deleted_at is not null then raise exception 'That host no longer exists' using errcode = 'check_violation'; end if;
    if h.city_slug <> new.city_slug then
      raise exception '% hosts in %, not in %', h.name, h.city_slug, new.city_slug using errcode = 'check_violation';
    end if;
    if h.status <> 'active' and new.status in ('pending', 'approved')
       and (tg_op = 'INSERT' or new.host_id is distinct from old.host_id or new.status is distinct from old.status) then
      raise exception '% is inactive. Activate the host first or pick another.', h.name using errcode = 'check_violation';
    end if;
    if new.status in ('pending', 'approved') and new.deleted_at is null then
      select c.title, c.starts_at into clash from public.custom_plans c
      where c.host_id = new.host_id and c.id <> new.id and c.deleted_at is null and c.status in ('pending', 'approved')
        and tstzrange(c.starts_at, c.ends_at) && tstzrange(new.starts_at, new.ends_at)
      limit 1;
      if found then
        raise exception '% is already hosting "%" at that time (%). Pick another time or host.', h.name, clash.title,
          to_char(clash.starts_at at time zone 'Asia/Kolkata', 'DD Mon, FMHH12:MI AM') using errcode = 'check_violation';
      end if;
    end if;
    new.host_name := h.name;
  else
    new.host_name := null;
  end if;

  new.starts_on := (new.starts_at at time zone 'Asia/Kolkata')::date;
  new.time_label := private.ist_label(new.starts_at);
  new.end_label := private.ist_label(new.ends_at);
  if new.plan_ref is null then
    new.plan_ref := 'x' || new.id || '-' || new.city_slug || '-' || to_char(new.starts_on, 'YYYYMMDD');
  end if;
  if new.status = 'approved' and new.approved_at is null then new.approved_at := now(); end if;

  if tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null
     and exists (select 1 from public.plan_requests pr where pr.plan_ref = new.plan_ref and pr.status in ('approved', 'attended')) then
    raise exception 'This event has confirmed bookings, so it can''t be deleted. Cancel it instead.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create or replace function private.plan_open(p_ref text)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare c public.custom_plans; d text; cutoff timestamptz;
begin
  select * into c from public.custom_plans where plan_ref = p_ref;
  if found then
    cutoff := coalesce(c.booking_closes_at, c.starts_at - interval '1 hour');
    return c.deleted_at is null and c.status = 'approved' and c.is_active and now() < cutoff;
  end if;
  if exists (select 1 from public.hidden_templates h where p_ref like h.key || '-%') then return false; end if;
  d := substring(p_ref from '([0-9]{8})$');
  if d is null then return false; end if;
  return to_date(d, 'YYYYMMDD') >= (now() at time zone 'Asia/Kolkata')::date;
end $$;

create or replace function private.plan_price(p_ref text)
returns table(price integer, price_type text, seats integer, open_ok boolean, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare c public.custom_plans; cutoff timestamptz;
begin
  select * into c from public.custom_plans where plan_ref = p_ref;
  if found then
    cutoff := coalesce(c.booking_closes_at, c.starts_at - interval '1 hour');
    return query select c.price, c.price_type, c.seats::int,
      (c.deleted_at is null and c.status = 'approved' and c.is_active and now() < cutoff),
      case when c.deleted_at is not null or c.status <> 'approved' or not c.is_active then 'This plan isn''t open for requests'
           when now() >= cutoff then 'Requests for this plan are closed' end;
  else
    return query select null::int, null::text, null::int, private.plan_open(p_ref),
      case when private.plan_open(p_ref) then null else 'Requests for this plan are closed' end;
  end if;
end $$;

create or replace function private.plan_request_open()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.custom_plans%rowtype; d date; cutoff timestamptz;
begin
  if tg_op = 'UPDATE' and not (old.status = 'cancelled' and new.status in ('pending', 'waitlisted')) then return new; end if;
  if new.plan_ref like 'x%' then
    select * into c from public.custom_plans where plan_ref = new.plan_ref;
    if not found or c.deleted_at is not null or c.status <> 'approved' or not c.is_active then
      raise exception 'This plan isn''t open for requests' using errcode = 'check_violation';
    end if;
    cutoff := coalesce(c.booking_closes_at, c.starts_at - interval '1 hour');
    if now() >= cutoff then
      raise exception 'Requests for this plan are closed' using errcode = 'check_violation';
    end if;
  else
    begin d := to_date(substring(new.plan_ref from '([0-9]{8})$'), 'YYYYMMDD'); exception when others then d := null; end;
    if d is not null and d < (now() at time zone 'Asia/Kolkata')::date then
      raise exception 'This plan has already happened' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.hidden_templates h where new.plan_ref like h.key || '-%') then
      raise exception 'This plan isn''t open for requests' using errcode = 'check_violation';
    end if;
  end if;
  -- The cutoff check above deliberately runs before team/admin bypasses.
  if auth.uid() is null or private.can_manage_plan(new.plan_ref) then return new; end if;
  return new;
end $$;


-- Distinguish the booking window from attendance/check-in timing.
create function private.booking_review_closed(p_ref text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select now() >= coalesce(c.booking_closes_at,c.starts_at) or c.deleted_at is not null or c.status='cancelled' from public.custom_plans c where c.plan_ref=p_ref),private.plan_started(p_ref))
$$;
revoke all on function private.booking_review_closed(text) from public,anon,authenticated;

-- Keep existing approval, FIFO, payment and permission logic; only replace cutoff predicates.
do $migration$
declare sig text; def text; patched text;
begin
 foreach sig in array array[
 'public.admin_approve_seat_request(bigint,text,text,integer)',
 'public.host_review_seat_request(bigint,text,text,integer,text)',
 'public.host_seat_requests(text)',
 'public.admin_remind_seat_host(text)',
 'private.expired_request_lock()',
 'private.rebalance_waitlist(text)',
 'private.expire_requests()',
 'public.seat_review_availability(text)',
 'public.review_event_seat_request(bigint,text,text,integer,text,text)',
 'private.guard_waitlist_review()',
 'private.rebalance_on_capacity_change()',
 'public.payment_reserve_checkout(uuid,text,bigint,integer,text)',
 'public.payment_finalize_capture(text,text,integer,text,jsonb)'
 ] loop
   select pg_get_functiondef(sig::regprocedure) into def;
   patched := replace(def, 'private.plan_started(', 'private.booking_review_closed(');
   patched := replace(patched, 'least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)', 'coalesce(e.booking_closes_at,e.starts_at)');
   patched := replace(patched, 'least(coalesce(new.booking_closes_at,new.starts_at),new.starts_at)', 'coalesce(new.booking_closes_at,new.starts_at)');
   patched := replace(patched, 'least(c.booking_closes_at,c.starts_at-interval ''1 hour'')', 'c.booking_closes_at');
   patched := replace(patched, 'Booking and payment close one hour before the event', 'Booking and payment window is closed');
   patched := replace(patched, 'This event has already started', 'The booking window has closed');
   if patched = def then raise exception 'Expected booking predicate missing in %', sig; end if;
   execute patched;
 end loop;
end $migration$;

-- Validation at transaction end, after event_locations has been written. Existing
-- published events can still be edited without forcing new required fields.
create or replace function private.require_verified_publication() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 if new.status<>'approved' or not new.is_active or new.deleted_at is not null then return new; end if;
 if tg_op='UPDATE' and old.status='approved' and old.is_active and old.deleted_at is null then return new; end if;
 select * into c from public.custom_plans where id=new.id;
 if not found or c.status<>'approved' or not c.is_active or c.deleted_at is not null then return new; end if;
 if not private.event_listable(c) then raise exception 'Cannot publish a QA or test meetup.' using errcode='23514'; end if;
 if length(trim(coalesce(c.area,'')))<2 or length(trim(coalesce(c.blurb,'')))<20
   or not exists(select 1 from unnest(c.steps) s where length(trim(s))>0)
   or nullif(trim(c.image_url),'') is null or c.seats<2
   or c.starts_at is null or c.ends_at is null or c.booking_closes_at<=now()
   or not exists(select 1 from public.event_locations l where l.plan_id=c.id
     and (nullif(trim(l.address),'') is not null or (nullif(trim(l.maps_url),'') is not null and private.valid_maps_url(l.maps_url))))
 then raise exception 'Cannot publish: add venue, schedule, seats, description, itinerary and cover image' using errcode='23514'; end if;
 return new;
end $$;
