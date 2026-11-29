-- Undo for 20261129010000_event_time_change_notifications.sql
begin;
drop trigger if exists custom_plans_notify_time_change on public.custom_plans;
drop function if exists private.notify_event_time_change();
commit;
