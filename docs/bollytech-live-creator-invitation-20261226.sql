-- Emergency, event-specific complimentary window until 23:00 IST today. Paid booking cutoff stays unchanged.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION private.bollytech_late_creator_open(p_ref text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 select p_ref='x1139-bhilwara-20261226' and now() < timestamptz '2026-12-26 23:00:00+05:30' and exists(select 1 from private.bollytech_complimentary_campaign c join public.custom_plans e using(plan_ref) where c.plan_ref=p_ref and c.enabled and e.status='approved' and e.is_active and e.deleted_at is null and now()<e.ends_at and private.event_ready(e))
$$;
REVOKE ALL ON FUNCTION private.bollytech_late_creator_open(text) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.bollytech_invitation_status(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce((
  select jsonb_build_object('valid',c.enabled and e.status='approved' and e.is_active and e.deleted_at is null and (now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) or private.bollytech_late_creator_open(c.plan_ref)),
   'remaining',case when exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.status='waitlisted' and r.auto_closed_at is null) then 0 else greatest(0,least(c.claim_limit-(select count(*)::int from public.plan_requests r where r.plan_ref=c.plan_ref and r.is_complimentary),e.seats-private.confirmed_event_seats(c.plan_ref))) end)
  from private.bollytech_complimentary_campaign c join public.custom_plans e on e.plan_ref=c.plan_ref where c.token=p_token
 ),jsonb_build_object('valid',false,'remaining',0))
$function$;
CREATE OR REPLACE FUNCTION public.claim_bollytech_invitation(p_token uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare who uuid:=private.current_user_id(); c private.bollytech_complimentary_campaign; e public.custom_plans; existing public.plan_requests; new_id bigint;
begin
 if auth.uid() is null or who is null or not exists(select 1 from auth.users a where a.id=auth.uid() and a.email_confirmed_at is not null) then raise exception 'Sign in with a verified account first' using errcode='42501'; end if;
 select * into c from private.bollytech_complimentary_campaign where token=p_token;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 perform private.lock_event_seats(c.plan_ref,true);
 select * into c from private.bollytech_complimentary_campaign where token=p_token for update;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 select * into existing from public.plan_requests where plan_ref=c.plan_ref and user_id=who and is_complimentary;
 if found then
   if existing.status in ('pending','waitlisted','approved','attended') then return existing.id; end if;
   raise exception 'This complimentary invitation was already used';
 end if;
 select * into e from public.custom_plans where plan_ref=c.plan_ref for share;
 if not found or not c.enabled or not coalesce(private.event_ready(e),false) or e.status<>'approved' or not e.is_active or e.deleted_at is not null or (now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) and not private.bollytech_late_creator_open(c.plan_ref)) then raise exception 'This invitation is closed'; end if;
 if (select count(*) from public.plan_requests r where r.plan_ref=c.plan_ref and r.is_complimentary)>=c.claim_limit then raise exception 'Complimentary invitations are full'; end if;
 if private.confirmed_event_seats(c.plan_ref)>=e.seats or exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.status='waitlisted' and r.auto_closed_at is null) then raise exception 'No invitation seat is currently available'; end if;
 if exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.user_id=who and r.status not in ('cancelled','declined')) then raise exception 'You already have a booking; manage it from Your Plans'; end if;
 insert into public.plan_requests(plan_ref,user_id,party_size,bollytech_pass_size,is_complimentary,status)
 values(c.plan_ref,who,1,1,true,'pending') returning id into new_id;
 if not exists(select 1 from public.plan_requests where id=new_id and status in ('pending','waitlisted')) then raise exception 'Your invitation request could not be submitted. Please try again later'; end if;
 return new_id;
end $function$;
CREATE OR REPLACE FUNCTION private.plan_request_open()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.custom_plans%rowtype; d date; cutoff timestamptz;
begin
  if tg_op = 'UPDATE' and not (old.status = 'cancelled' and new.status in ('pending', 'waitlisted')) then return new; end if;
  if new.plan_ref like 'x%' then
    select * into c from public.custom_plans where plan_ref = new.plan_ref;
    if not found or c.deleted_at is not null or c.status <> 'approved' or not c.is_active then
      raise exception 'This plan isn''t open for requests' using errcode = 'check_violation';
    end if;
    cutoff := coalesce(c.booking_closes_at, c.starts_at - interval '1 hour');
    if now() >= cutoff and not (new.is_complimentary and private.bollytech_late_creator_open(new.plan_ref)) then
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
end $function$;
CREATE OR REPLACE FUNCTION private.expired_request_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if old.auto_closed_at is not null and old.status = 'declined' and new.status is distinct from old.status then
    raise exception 'This request expired when the event started. It can''t be changed.' using errcode = 'check_violation';
  end if;
  if new.status in ('approved', 'waitlisted') and old.status in ('pending', 'waitlisted') and new.status <> old.status
     and coalesce(current_setting('meetra.queue', true), '') <> '1' and private.booking_review_closed(new.plan_ref) and not (new.is_complimentary and private.bollytech_late_creator_open(new.plan_ref)) then
    raise exception 'The booking window has closed, so this request has expired.' using errcode = 'check_violation';
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.guard_waitlist_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status='approved' and old.status in ('pending','waitlisted','declined') then
    if exists(select 1 from public.custom_plans e where e.plan_ref=new.plan_ref
       and now()>=coalesce(e.booking_closes_at,e.starts_at)) and not (new.is_complimentary and private.bollytech_late_creator_open(new.plan_ref)) then
      raise exception 'Booking review is closed' using errcode='23514';
    end if;
    if old.status='waitlisted' then
      raise exception 'This request must move to pending through the waiting list first' using errcode='23514';
    end if;
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION private.expire_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ref text; n int:=0; changed int;
begin
  for ref in select distinct r.plan_ref from public.plan_requests r
    left join public.custom_plans e on e.plan_ref=r.plan_ref
    where r.status in ('pending','waitlisted') and not (r.is_complimentary and private.bollytech_late_creator_open(r.plan_ref)) and
      (private.booking_review_closed(r.plan_ref) or now()>=coalesce(e.booking_closes_at,e.starts_at))
  loop
    if not pg_try_advisory_xact_lock(hashtext('plan:'||ref)) then continue; end if;
    update public.plan_requests r set status='declined',auto_closed_at=now()
      where r.plan_ref=ref and r.status in ('pending','waitlisted') and not (r.is_complimentary and private.bollytech_late_creator_open(r.plan_ref)) and
       (private.booking_review_closed(ref) or exists(select 1 from public.custom_plans e where e.plan_ref=ref
          and now()>=coalesce(e.booking_closes_at,e.starts_at)));
    get diagnostics changed=row_count;
    n:=n+changed;
  end loop;
  return n;
end $function$;
CREATE OR REPLACE FUNCTION public.host_review_seat_request(p_id bigint, p_ref text, p_expected_status text, p_party_size integer, p_decision text)
 RETURNS TABLE(outcome text, available_seats integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  available integer; target text; previous text;
begin
  if not (private.is_plan_host(p_ref) or private.can_cohost(p_ref,'guests')) then raise exception 'Assigned host only' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','declined') then
    raise exception 'Invalid decision' using errcode='22023';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  if not found or e.deleted_at is not null or e.status <> 'approved' or not e.is_active then
    raise exception 'Event is not available' using errcode='42501';
  end if;
  if not private.can_cohost(p_ref,'guests') then
    perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
      where h.id=e.host_id and u.auth_id=auth.uid() and not u.is_banned
      and h.status='active' and h.deleted_at is null for share of h,u;
    if not found then raise exception 'Assigned host only' using errcode='42501'; end if;
  end if;
  select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
  if not found or r.user_id=private.current_user_id() or r.auto_closed_at is not null
    or r.status not in ('pending','waitlisted') or r.status is distinct from p_expected_status
    or r.party_size is distinct from p_party_size then
    return query select 'stale'::text,null::integer; return;
  end if;
  if private.booking_review_closed(p_ref) and not (r.is_complimentary and private.bollytech_late_creator_open(p_ref)) then raise exception 'The booking window has closed' using errcode='23514'; end if;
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
        jsonb_build_object('plan_ref',p_ref,'host_id',e.host_id,'actor_role',case when private.can_cohost(p_ref,'guests') then 'cohost' else 'host' end));
    end if;
  end if;
  return query select target, case when target='approved' then available-r.party_size else available end;
end $function$;
CREATE OR REPLACE FUNCTION public.admin_approve_seat_request(p_id bigint, p_ref text, p_expected_status text, p_party_size integer)
 RETURNS TABLE(outcome text, available_seats integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if private.booking_review_closed(p_ref) and not (r.is_complimentary and private.bollytech_late_creator_open(p_ref)) then
    raise exception 'The booking window has closed.' using errcode = '23514';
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
end $function$;
CREATE OR REPLACE FUNCTION public.review_event_seat_request(p_id bigint, p_ref text, p_expected_status text, p_party_size integer, p_decision text, p_reason text DEFAULT NULL::text)
 RETURNS TABLE(outcome text, available_seats integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  is_admin boolean; available integer;
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false) or private.can_cohost(p_ref,'guests')) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  is_admin:=coalesce(private.can_manage_plan(p_ref),false);
  if not is_admin and not private.can_cohost(p_ref,'guests') then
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
    or (r.status in ('pending','waitlisted','declined') and now()>=coalesce(e.booking_closes_at,e.starts_at) and not (r.is_complimentary and private.bollytech_late_creator_open(p_ref))) then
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
end $function$;
CREATE OR REPLACE FUNCTION public.host_seat_requests(p_plan_ref text)
 RETURNS TABLE(request_id bigint, display_name text, full_name text, status text, party_size smallint, icebreaker text, requested_at timestamp with time zone, decided_at timestamp with time zone, expired boolean, paid boolean, refund_status text, response text, can_review boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (private.is_plan_host(p_plan_ref) or private.can_cohost(p_plan_ref,'guests')) then raise exception 'Assigned host only' using errcode='42501'; end if;
  return query select r.id,u.display_name,case when r.status in ('approved','attended') then p.full_name else null end,r.status,coalesce(ac.party_size,r.party_size),r.icebreaker,r.created_at,r.decided_at,
    r.auto_closed_at is not null,r.paid_at is not null,r.refund_status,
    case when r.status='cancelled' and ac.request_id is not null then 'cancelled'
         when pilot.plan_ref is not null and r.status in ('approved','attended') then
           case when r.reconfirmed_at is not null then 'going' else 'no_reply' end
         else null end,
    (r.status in ('pending','waitlisted') and r.auto_closed_at is null and r.user_id<>private.current_user_id()
      and e.status='approved' and e.is_active and (not private.booking_review_closed(p_plan_ref) or (r.is_complimentary and private.bollytech_late_creator_open(p_plan_ref))))
  from public.plan_requests r join public.users u on u.id=r.user_id
  join public.custom_plans e on e.plan_ref=r.plan_ref
  left join public.user_private p on p.user_id=u.id
  left join private.attendance_pilot_plans pilot on pilot.plan_ref=r.plan_ref
  left join private.attendance_pilot_cancellations ac on ac.request_id=r.id
  where r.plan_ref=p_plan_ref
  order by (r.status not in ('pending','waitlisted')),r.created_at,r.id;
end $function$;
CREATE OR REPLACE FUNCTION public.seat_review_availability(p_ref text)
 RETURNS TABLE(capacity integer, available_seats integer, review_open boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false) or private.can_cohost(p_ref,'guests')) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  return query select e.seats::integer, greatest(0,e.seats-private.confirmed_event_seats(p_ref)),
    e.status='approved' and e.is_active and e.deleted_at is null
      and (now()<coalesce(e.booking_closes_at,e.starts_at) or private.bollytech_late_creator_open(p_ref))
  from public.custom_plans e where e.plan_ref=p_ref;
end $function$;
DO $$ BEGIN
 if not private.bollytech_late_creator_open('x1139-bhilwara-20261226') then raise exception 'late invitation must be open'; end if;
 if private.bollytech_late_creator_open('other-event') then raise exception 'scope leak'; end if;
 if not (public.bollytech_invitation_status('d47ea874-5e8e-4ae9-92d6-ff390dbb0ae1')->>'valid')::boolean then raise exception 'original QR not valid'; end if;
 if (public.bollytech_invitation_status('00000000-0000-0000-0000-000000000000')->>'valid')::boolean then raise exception 'invalid QR accepted'; end if;
 if not private.booking_review_closed('x1139-bhilwara-20261226') then raise exception 'paid window reopened'; end if;
 if has_column_privilege('authenticated','public.plan_requests','is_complimentary','INSERT') then raise exception 'marker forgery'; end if;
 BEGIN perform public.claim_bollytech_invitation('d47ea874-5e8e-4ae9-92d6-ff390dbb0ae1'); raise exception 'unauthenticated claim accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
COMMIT;
