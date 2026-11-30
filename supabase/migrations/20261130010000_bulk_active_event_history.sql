-- Owner's points 1 + 4 (30 Nov 2026).
-- 1) Bulk Active / Inactive for many events at once. An event is never switched off while it has a booking
--    (confirmed / attended seats, or pending / waitlisted requests): it is skipped and reported with its name,
--    seats and date. The rest are switched with the existing admin_set_event_active (same rules + audit row).
-- 4) Event history shows a name for every row (rows written without actor_name get it from actor_id).
-- Rollback: drop function public.admin_bulk_set_active(bigint[], boolean, text);
--           re-run admin_event_history from 20261123000000_phase2_maker_checker.sql.

create or replace function public.admin_bulk_set_active(p_ids bigint[], p_active boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.custom_plans; booked int; waiting int;
  changed jsonb := '[]'::jsonb; blocked jsonb := '[]'::jsonb; failed jsonb := '[]'::jsonb;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Pick at least one event'; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'Pick at most 200 events at once'; end if;
  for c in select * from public.custom_plans where id = any(p_ids) and deleted_at is null order by starts_at loop
    if not p_active then
      select coalesce(sum(party_size) filter (where status in ('approved', 'attended')), 0)::int,
             coalesce(sum(party_size) filter (where status in ('pending', 'waitlisted')), 0)::int
        into booked, waiting
        from public.plan_requests where plan_ref = c.plan_ref;
      if booked + waiting > 0 then
        blocked := blocked || jsonb_build_object('id', c.id, 'title', c.title, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
                                                 'booked', booked, 'waiting', waiting);
        continue;
      end if;
    end if;
    begin
      perform public.admin_set_event_active(c.id, p_active, p_reason);
      changed := changed || to_jsonb(c.id);
    exception when others then
      failed := failed || jsonb_build_object('id', c.id, 'title', c.title, 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('changed', changed, 'blocked', blocked, 'failed', failed);
end $$;
revoke all on function public.admin_bulk_set_active(bigint[], boolean, text) from public, anon;
grant execute on function public.admin_bulk_set_active(bigint[], boolean, text) to authenticated;

create or replace function public.admin_event_history(p_id bigint)
returns table (at timestamptz, who text, action text, summary text, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  return query
  select a.at, coalesce(a.actor_name, private.user_name(a.actor_id), 'System'), a.action, a.summary, a.details from public.audit_log a
  where (a.entity = 'event' and a.entity_id = p_id::text)
     or (a.entity = 'request' and (a.details ->> 'entity') = 'event' and (a.details ->> 'target_id') = p_id::text)
  order by a.at desc limit 200;
end $$;
