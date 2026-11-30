-- Clear history words (owner: "what is live, what was deleted?", 30 Nov 2026).
-- 1) Switching an example plan (template) off/on was logged as an EVENT "deleted"/"restored" with no name, so the
--    Activity log looked like 26 events were deleted. Now: entity 'template', action 'hidden'/'shown', with the admin's name.
-- 2) Hiding / showing an event is logged with the admin's name ("Hidden from the site: ...").
-- Old log rows are kept as they are (the log is never edited).
-- Rollback: re-run admin_hide_template (20261126100000) and admin_set_event_active (20261127010000).

create or replace function public.admin_hide_template(p_key text, p_hide boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  if p_hide then
    insert into public.hidden_templates (key, hidden_by) values (p_key, private.current_user_id()) on conflict (key) do nothing;
  else
    delete from public.hidden_templates where key = p_key;
  end if;
  perform private.log(case when p_hide then 'hidden' else 'shown' end, 'template', p_key,
    case when p_hide then 'Template switched off: ' else 'Template switched on: ' end || p_key, '{}'::jsonb);
end $$;
revoke all on function public.admin_hide_template(text, boolean) from public, anon;
grant execute on function public.admin_hide_template(text, boolean) to authenticated;

create or replace function public.admin_set_event_active(p_id bigint, p_active boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.custom_plans; n int;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into c from public.custom_plans where id = p_id and deleted_at is null for update;
  if not found then raise exception 'Event not found'; end if;
  if c.status <> 'approved' then raise exception 'Only live events can be switched (this one is %)', c.status; end if;
  if c.is_active = p_active then return; end if;
  if not p_active then
    select coalesce(sum(party_size), 0) into n from public.plan_requests where plan_ref = c.plan_ref and status in ('approved', 'attended');
    if n > 0 then raise exception '% guest(s) already have a confirmed seat. Cancel the event (with a reason) so they are told and refunded.', n using errcode = 'check_violation'; end if;
    update public.plan_requests set status = 'declined', auto_closed_at = now() where plan_ref = c.plan_ref and status in ('pending', 'waitlisted');
  end if;
  update public.custom_plans set is_active = p_active where id = p_id;
  perform private.log(case when p_active then 'activated' else 'deactivated' end, 'event', p_id::text,
          case when p_active then 'Shown on the site: ' else 'Hidden from the site: ' end || c.title,
          jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), '')));
end $$;
revoke all on function public.admin_set_event_active(bigint, boolean, text) from public, anon;
grant execute on function public.admin_set_event_active(bigint, boolean, text) to authenticated;
