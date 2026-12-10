-- Prevent delegated approval outcomes from falling through to a second stale row.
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
