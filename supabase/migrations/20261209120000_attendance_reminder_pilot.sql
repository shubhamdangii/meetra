-- Enroll a fixed set of up to three upcoming free Ahmedabad/Gandhinagar meetups.
create table private.attendance_pilot_plans (
  plan_ref text primary key references public.custom_plans (plan_ref) on delete cascade
);
create table private.attendance_reminder_sent (
  plan_ref text references private.attendance_pilot_plans on delete cascade,
  user_id uuid references public.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (plan_ref, user_id)
);
create table private.attendance_pilot_cancellations (
  request_id bigint primary key references public.plan_requests (id) on delete cascade,
  party_size smallint not null,
  cancelled_at timestamptz not null default now()
);
revoke all on private.attendance_pilot_plans, private.attendance_reminder_sent,
  private.attendance_pilot_cancellations from public, anon, authenticated;

insert into private.attendance_pilot_plans (plan_ref)
select p.plan_ref
from public.custom_plans p
where p.city_slug in ('ahmedabad', 'gandhinagar') and p.price_type = 'free'
  and p.status = 'approved' and p.is_active and p.deleted_at is null
  and p.starts_at > now()
order by p.starts_at, p.id
limit 3;

create function private.track_attendance_pilot_response()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.attendance_pilot_plans p where p.plan_ref = new.plan_ref) then
    return new;
  end if;

  if new.status = 'cancelled' and old.status in ('approved', 'attended') then
    insert into private.attendance_pilot_cancellations (request_id, party_size)
    values (old.id, old.party_size)
    on conflict (request_id) do update
      set party_size = excluded.party_size, cancelled_at = excluded.cancelled_at;
  elsif old.status = 'cancelled' and new.status <> 'cancelled' then
    -- A reused request row belongs to a fresh booking attempt.
    new.reconfirmed_at := null;
    delete from private.attendance_pilot_cancellations where request_id = old.id;
  end if;
  return new;
end $$;
revoke all on function private.track_attendance_pilot_response() from public, anon, authenticated;

create trigger attendance_pilot_response
before update of status on public.plan_requests
for each row when (old.status is distinct from new.status)
execute function private.track_attendance_pilot_response();

create function public.plan_attendance_pilot(p_plan_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(private.can_manage_plan(p_plan_ref) or private.is_plan_host(p_plan_ref), false) then
    raise exception 'Team or the plan''s host only' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from private.attendance_pilot_plans where plan_ref = p_plan_ref) then
    return null;
  end if;

  return (select coalesce(jsonb_agg(jsonb_build_object(
    'request_id', r.id, 'display_name', u.display_name, 'full_name', p.full_name,
    'status', r.status, 'party_size', coalesce(c.party_size, r.party_size),
    'response', case when r.status = 'cancelled' then 'cancelled'
                     when r.reconfirmed_at is not null then 'going'
                     else 'no_reply' end
  ) order by u.display_name, r.id), '[]'::jsonb)
  from public.plan_requests r
  join public.users u on u.id = r.user_id
  left join public.user_private p on p.user_id = r.user_id
  left join private.attendance_pilot_cancellations c on c.request_id = r.id
  where r.plan_ref = p_plan_ref
    and (r.status in ('approved', 'attended') or (r.status = 'cancelled' and c.request_id is not null)));
end $$;
revoke all on function public.plan_attendance_pilot(text) from public, anon;
grant execute on function public.plan_attendance_pilot(text) to authenticated;

-- A member can always read their own pilot reminder, even with admin MFA enforcement.
create policy attendance_reminder_read on public.admin_notifications for select to authenticated
using (kind = 'attendance_reminder' and user_id = (select private.current_user_id()));

create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.admin_notifications set read_at = now()
  where user_id = private.current_user_id() and read_at is null
    and (p_ids is null or id = any(p_ids))
    and (
      kind in ('admin_security', 'attendance_reminder')
      or private.is_team()
      or to_regprocedure('private.admin_security_enforced()') is null
    );
end $$;

-- Keep this pilot in the site bell. Other notification types keep using the existing push function.
drop trigger if exists admin_notifications_push on public.admin_notifications;
create trigger admin_notifications_push after insert on public.admin_notifications
for each row when (new.kind <> 'attendance_reminder')
execute function private.push_admin_notification();

create function private.send_due_attendance_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare sent_count integer;
begin
  with eligible as (
    select r.plan_ref, r.user_id, p.title, p.starts_at
    from private.attendance_pilot_plans pilot
    join public.custom_plans p using (plan_ref)
    join public.plan_requests r using (plan_ref)
    join public.users u on u.id = r.user_id
    where p.status = 'approved' and p.is_active and p.deleted_at is null
      and p.city_slug in ('ahmedabad', 'gandhinagar') and p.price_type = 'free'
      and p.starts_at > now() and p.starts_at <= now() + interval '3 hours'
      and r.status = 'approved' and r.reconfirmed_at is null and not u.is_banned
      and not exists (
        select 1 from private.attendance_reminder_sent s where s.plan_ref = r.plan_ref and s.user_id = r.user_id
      )
    for share of p, r skip locked
  ), claimed as (
    insert into private.attendance_reminder_sent (plan_ref, user_id)
    select e.plan_ref, e.user_id from eligible e
    on conflict do nothing
    returning plan_ref, user_id
  )
  insert into public.admin_notifications (user_id, kind, title, body, link)
  select c.user_id, 'attendance_reminder', 'Still joining us?',
    e.title || ' starts at ' || to_char(e.starts_at at time zone 'Asia/Kolkata', 'FMHH12:MI AM')
      || ' IST. Open Your Plans to confirm or cancel your seat.',
    '/saved/'
  from claimed c
  join eligible e using (plan_ref, user_id);

  get diagnostics sent_count = row_count;
  return sent_count;
end $$;
revoke all on function private.send_due_attendance_reminders() from public, anon, authenticated;

select cron.schedule('meetra-attendance-reminders', '*/5 * * * *', 'select private.send_due_attendance_reminders()');
