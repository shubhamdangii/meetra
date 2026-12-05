-- Event times: no 4-hour rule. Admins and hosts can create or move an event to any future time, even minutes away,
-- and choose any booking close time up to the start (left empty = open until the start). Requests stop once the
-- close time passes, and never after the start. Existing events keep the close times they already have.
CREATE OR REPLACE FUNCTION private.custom_plan_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- booking close: any time up to the start, no fixed gap; left empty = requests stay open until the start
  new.booking_closes_at := coalesce(new.booking_closes_at, new.starts_at);
  if new.booking_closes_at > new.starts_at then
    raise exception 'Bookings must close at or before the event start' using errcode = 'check_violation';
  end if;
  dates_changed := tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at;
  if new.deleted_at is null and new.status <> 'cancelled' then
    if dates_changed and new.starts_at <= now() then
      raise exception 'The start date/time can''t be in the past' using errcode = 'check_violation';
    end if;
    -- a close time that is being set must still be ahead (an old one that already passed may stay as it is)
    if (tg_op = 'INSERT' or new.booking_closes_at is distinct from old.booking_closes_at) and new.booking_closes_at <= now() then
      raise exception 'The booking close time is already past' using errcode = 'check_violation';
    end if;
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

  new.starts_on  := (new.starts_at at time zone 'Asia/Kolkata')::date;
  new.time_label := private.ist_label(new.starts_at);
  new.end_label  := private.ist_label(new.ends_at);
  if new.plan_ref is null then
    new.plan_ref := 'x' || new.id || '-' || new.city_slug || '-' || to_char(new.starts_on, 'YYYYMMDD');
  end if;
  if new.status = 'approved' and new.approved_at is null then new.approved_at := now(); end if;

  if tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null
     and exists (select 1 from public.plan_requests pr where pr.plan_ref = new.plan_ref and pr.status in ('approved', 'attended')) then
    raise exception 'This event has confirmed bookings, so it can''t be deleted. Cancel it instead.' using errcode = 'check_violation';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.plan_open(p_ref text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.custom_plans; d text;
begin
  select * into c from public.custom_plans where plan_ref = p_ref;
  if found then
    return c.deleted_at is null and c.status = 'approved' and c.is_active and now() < coalesce(c.booking_closes_at, c.starts_at);
  end if;
  if exists (select 1 from public.hidden_templates h where p_ref like h.key || '-%') then return false; end if;
  d := substring(p_ref from '([0-9]{8})$');
  if d is null then return false; end if;
  return to_date(d, 'YYYYMMDD') >= (now() at time zone 'Asia/Kolkata')::date;
end $function$;
