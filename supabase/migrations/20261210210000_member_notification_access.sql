-- Restore personal booking notifications without exposing admin-only operational notices.
-- Keep the allowlist explicit: admin security, attendance and host policies remain unchanged.
create policy personal_member_notification_read on public.admin_notifications for select to authenticated
using (user_id = (select private.current_user_id()) and kind in (
  'seat_requested','seat_updated','seat_approved','seat_waitlisted','seat_expired',
  'seat_next','seat_declined','checked_in','host_announced','event_moved',
  'host_app_shortlisted','host_app_call_scheduled','host_app_trial','host_app_approved',
  'host_app_rejected','host_app_call_updated'
));

create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.admin_notifications set read_at=now()
  where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
    and (kind in ('admin_security','attendance_reminder','host_seat_review','host_seat_reminder','host_assigned','host_removed',
      'seat_requested','seat_updated','seat_approved','seat_waitlisted','seat_expired',
      'seat_next','seat_declined','checked_in','host_announced','event_moved',
      'host_app_shortlisted','host_app_call_scheduled','host_app_trial','host_app_approved',
      'host_app_rejected','host_app_call_updated') or private.is_team());
end $$;

-- Account/device reconciliation: server delivery may prune a subscription while the
-- browser still reports a local endpoint. Return only whether THIS member owns it.
create function public.my_push_sub_registered(p_endpoint text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.admin_push_subs
    where endpoint=p_endpoint and user_id=private.current_user_id())
$$;
revoke all on function public.my_push_sub_registered(text) from public,anon;
grant execute on function public.my_push_sub_registered(text) to authenticated;

-- Defense in depth, matching the production migration option selected in SQL Editor.
alter table private.host_seat_reminders enable row level security;
