-- Seat requests close at least one hour before every real event starts.
-- Use one consistent cutoff for every city and plan.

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

  new.booking_closes_at := new.starts_at - interval '1 hour';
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
    cutoff := c.starts_at - interval '1 hour';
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
    cutoff := c.starts_at - interval '1 hour';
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
    cutoff := c.starts_at - interval '1 hour';
    if now() >= cutoff then
      raise exception 'Requests for this plan closed one hour before it started' using errcode = 'check_violation';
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

-- Normalize existing future event deadlines so admin screens and the database agree.
update public.custom_plans
set booking_closes_at = starts_at - interval '1 hour'
where deleted_at is null
  and status = 'approved'
  and is_active
  and starts_at > now()
  and booking_closes_at is distinct from starts_at - interval '1 hour';
