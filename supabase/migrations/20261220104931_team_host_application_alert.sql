-- Deliver one generic notification per recipient for each new, reviewable application.
create table private.host_application_alert_deliveries (
  application_id bigint not null references public.host_applications(id) on delete cascade,
  recipient_id uuid not null references public.users(id) on delete cascade,
  primary key (application_id, recipient_id)
);
alter table private.host_application_alert_deliveries enable row level security;
revoke all on private.host_application_alert_deliveries from public, anon, authenticated;

create function private.deliver_host_application_alert(p_application_id bigint)
returns integer language plpgsql security definer set search_path='' as $$
declare delivered integer;
begin
  with pending as (
    select id, city_slug, user_id from public.host_applications
    where id=p_application_id and status in ('applied','shortlisted','waitlisted')
  ), recipients as (
    select private.main_admin_ids() as user_id
    union
    select ca.user_id from pending a
      join public.city_admins ca on ca.city_slug=a.city_slug
      join public.users u on u.id=ca.user_id and not u.is_banned
      join auth.users au on au.id=u.auth_id and au.email_confirmed_at is not null
      where au.banned_until is null or au.banned_until<=now()
  ), claimed as (
    insert into private.host_application_alert_deliveries(application_id,recipient_id)
    select a.id, r.user_id from pending a cross join recipients r
      join public.users u on u.id=r.user_id and not u.is_banned
      join auth.users au on au.id=u.auth_id
    where r.user_id<>a.user_id and (au.banned_until is null or au.banned_until<=now())
    on conflict do nothing
    returning recipient_id
  )
  insert into public.admin_notifications(user_id,kind,title,body,link)
    select recipient_id,'team_host_application','New host application',
      'A host application is ready to review in the Admin desk.','/admin/?tab=hosts&inbox=1'
    from claimed;
  get diagnostics delivered = row_count;
  return delivered;
end $$;

create function private.notify_new_host_application()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.deliver_host_application_alert(new.id);
  return new;
end $$;
create trigger notify_new_host_application after insert on public.host_applications
for each row execute function private.notify_new_host_application();
revoke all on function private.deliver_host_application_alert(bigint),
  private.notify_new_host_application() from public,anon,authenticated;

-- The generic alert may appear on the member-facing badge before admin MFA.
-- All application details and queues still use the existing verified-session rules.
create function private.can_read_host_application_alert(p_recipient uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_recipient=(select private.current_user_id()) and private.admin_team_identity()
$$;
revoke all on function private.can_read_host_application_alert(uuid) from public,anon,authenticated;
grant execute on function private.can_read_host_application_alert(uuid) to authenticated;

create policy personal_team_host_application_read on public.admin_notifications for select to authenticated
using (kind='team_host_application' and private.can_read_host_application_alert(user_id));

create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.admin_notifications set read_at=now()
  where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
    and (kind in ('admin_security','attendance_reminder','host_seat_review','host_seat_reminder','host_assigned','host_removed',
      'seat_requested','seat_updated','seat_approved','seat_waitlisted','seat_expired',
      'seat_next','seat_declined','checked_in','host_announced','event_moved',
      'host_app_shortlisted','host_app_call_scheduled','host_app_trial','host_app_approved',
      'host_app_rejected','host_app_call_updated','saved_seat_available','event_photos_ready','subadmin_assigned')
      or (kind='team_host_application' and private.can_read_host_application_alert(user_id))
      or private.is_team());
end $$;
