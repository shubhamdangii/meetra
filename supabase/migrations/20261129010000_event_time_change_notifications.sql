-- When an event's date or time changes (admin reschedule, after approval), tell ONLY the members who requested it or
-- have a seat (pending, approved, waitlisted). Nobody else is notified.
create or replace function private.notify_event_time_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
        was text := to_char(old.starts_at at time zone 'Asia/Kolkata', 'Dy FMDD Mon, FMHH12:MI am');
        now_ text := to_char(new.starts_at at time zone 'Asia/Kolkata', 'Dy FMDD Mon, FMHH12:MI am');
begin
  if new.starts_at is not distinct from old.starts_at and new.ends_at is not distinct from old.ends_at then return new; end if;
  if new.deleted_at is not null or new.status <> 'approved' then return new; end if;
  for r in select distinct user_id from public.plan_requests
           where plan_ref = new.plan_ref and status in ('pending', 'approved', 'waitlisted') loop
    perform private.notify(r.user_id, 'event_moved', '🗓 New date or time: ' || new.title,
      new.title || ' is now on ' || now_ || ' (was ' || was || '). Open the event to check it still works for you.',
      '/event/?id=' || new.plan_ref);
  end loop;
  return new;
end $$;
drop trigger if exists custom_plans_notify_time_change on public.custom_plans;
create trigger custom_plans_notify_time_change after update of starts_at, ends_at on public.custom_plans
  for each row execute function private.notify_event_time_change();
