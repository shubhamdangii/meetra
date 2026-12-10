-- Shared booking review: no new raw table permissions for hosts.
CREATE OR REPLACE FUNCTION private.plan_request_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare team boolean := auth.uid() is null or private.can_manage_plan(new.plan_ref)
  or coalesce(current_setting('meetra.queue', true), '') = '1'   -- the FIFO queue (private.rebalance_waitlist) moves requests
  or (tg_op = 'UPDATE' and private.is_plan_host(new.plan_ref)
      and coalesce(current_setting('meetra.host_review', true),'') = new.id::text
      and old.status in ('pending','waitlisted') and new.status in ('approved','declined','waitlisted')
      and new.user_id <> private.current_user_id())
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

-- Serialize with both seat allocations and assignment changes. The host profile
-- lock also prevents a concurrent deactivation from racing a decision.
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

-- A live, current-assignment lookup, not a stored host_id on each request.
-- No phone/email, private profile, or payment credentials are exposed.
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

-- Only the current host and city-scoped team are notified, without member PII.
create function private.notify_seat_review_team() returns trigger
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; host_uid uuid; recipient uuid;
begin
  if new.status not in ('pending','waitlisted') then return new; end if;
  if tg_op='UPDATE' and old.status<>'cancelled' then return new; end if;
  select * into e from public.custom_plans where plan_ref=new.plan_ref and deleted_at is null for share;
  if not found then return new; end if;
  select h.user_id into host_uid from public.host_profiles h join public.users u on u.id=h.user_id
    where h.id=e.host_id and h.status='active' and h.deleted_at is null and not u.is_banned;
  if host_uid is not null then
    perform private.notify(host_uid,'host_seat_review','New seat request','A booking request needs review in your host desk.','/host/');
  end if;
  for recipient in
    select private.main_admin_ids()
    union select ca.user_id from public.city_admins ca join public.users u on u.id=ca.user_id
      join auth.users a on a.id=u.auth_id where ca.city_slug=e.city_slug and not u.is_banned and a.email_confirmed_at is not null
  loop
    if recipient is distinct from host_uid then
      perform private.notify(recipient,'team_seat_review','New seat request','A booking request needs review in the admin desk.','/admin/');
    end if;
  end loop;
  return new;
end $$;
create trigger notify_seat_review_team after insert or update of status on public.plan_requests
for each row execute function private.notify_seat_review_team();

-- Event-wide cooldown; a newly assigned host has their own cooldown.
create table private.host_seat_reminders (
  plan_ref text not null, host_id bigint not null, sent_at timestamptz not null,
  primary key(plan_ref,host_id)
);
revoke all on private.host_seat_reminders from public,anon,authenticated;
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

-- Host notifications contain no guest information; preserve existing MFA for admin notices.
create policy host_review_notification_read on public.admin_notifications for select to authenticated
using (kind in ('host_seat_review','host_seat_reminder','host_assigned','host_removed') and user_id=(select private.current_user_id()));
create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.admin_notifications set read_at=now()
  where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
    and (kind in ('admin_security','attendance_reminder','host_seat_review','host_seat_reminder','host_assigned','host_removed')
      or private.is_team() or to_regprocedure('private.admin_security_enforced()') is null);
end $$;
revoke all on function private.notify_seat_review_team() from public,anon,authenticated;
revoke all on function public.host_review_seat_request(bigint,text,text,integer,text),
  public.host_seat_requests(text), public.admin_remind_seat_host(text) from public,anon;
grant execute on function public.host_review_seat_request(bigint,text,text,integer,text),
  public.host_seat_requests(text), public.admin_remind_seat_host(text) to authenticated;
