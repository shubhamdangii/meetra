-- Owner, 30 Nov 2026:
-- 1) Notification titles name the event (or host / refund) instead of a request code like "REQ-1176".
-- 2) "Refresh everyone's cache": an admin bumps a site version; every open browser sees the new number,
--    clears its saved copies of the site and reloads (logins and personal choices are kept).
-- Rollback: re-run approve_now + admin_decide_request from 20261130000000; drop function public.site_cache_version(), public.admin_refresh_cache().

create or replace function private.approve_now(r public.admin_requests)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); ev public.custom_plans; a uuid;
begin
  if r.entity = 'event' and r.action in ('create', 'update') then
    select * into ev from public.custom_plans where id = r.target_id;
    if coalesce((r.new_value ->> 'starts_at')::timestamptz, ev.starts_at) <= now() then
      raise exception 'This event''s start time has already passed. Pick a later date or time.';
    end if;
  end if;
  perform private.apply_request(r);
  update public.admin_requests set status = 'approved', checker_id = me, decided_at = now() where id = r.id;
  if r.entity <> 'refund' then   -- refunds are logged by the refund_request_closed trigger
  perform private.log('approved', 'request', r.req_no,
    r.req_no || ' done: ' || r.action || ' ' || r.entity || ' "' || r.target_label || '" (one main admin)',
    jsonb_build_object('maker', private.user_name(me)));
  end if;
  for a in select * from private.main_admin_ids() loop
    if a <> me then
      perform private.notify(a, 'info', coalesce(private.user_name(me), 'An admin') || ' changed ' || r.target_label,
        initcap(replace(r.action, '_', ' ')) || ' ' || r.entity || ': ' || r.target_label ||
        case when r.entity = 'refund' then ' · sent to Razorpay' else ' · live now' end,
        private.request_link(r.req_no));
    end if;
  end loop;
end $$;
revoke all on function private.approve_now(public.admin_requests) from public, anon, authenticated;

create or replace function public.admin_decide_request(p_id bigint, p_approve boolean, p_remark text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.admin_requests where id = p_id for update;
  if not found then raise exception 'Request not found' using errcode = 'no_data_found'; end if;
  if r.status <> 'pending' then raise exception '% is already %', r.req_no, r.status; end if;
  -- old requests from the maker-checker days: any main admin may decide them now, the maker too
  if not p_approve and char_length(trim(coalesce(p_remark, ''))) < 3 then raise exception 'Write a reason for rejecting (at least 3 characters)'; end if;

  if p_approve then
    if r.entity = 'event' and r.action in ('create', 'update') then
      select * into ev from public.custom_plans where id = r.target_id;
      if coalesce((r.new_value ->> 'starts_at')::timestamptz, ev.starts_at) <= now() then
        raise exception 'This event''s start time has already passed. Reject it so the maker can pick a new date.';
      end if;
    end if;
    perform private.apply_request(r);
    update public.admin_requests set status = 'approved', checker_id = me, checker_remark = nullif(trim(p_remark), ''), decided_at = now() where id = p_id;
  else
    update public.admin_requests set status = 'rejected', checker_id = me, checker_remark = trim(p_remark), decided_at = now() where id = p_id;
    if r.entity = 'event' and r.action = 'create' then update public.custom_plans set status = 'draft' where id = r.target_id and status = 'pending'; end if;
  end if;
  perform private.log(case when p_approve then 'approved' else 'rejected' end, 'request', r.req_no,
    r.req_no || ' ' || case when p_approve then 'approved' else 'rejected' end || ': ' || r.action || ' ' || r.entity || ' "' || r.target_label || '"',
    jsonb_build_object('remark', p_remark, 'maker', private.user_name(r.maker_id)));
  perform private.notify(r.maker_id, case when p_approve then 'approved' else 'rejected' end,
    r.target_label || ': ' || case when p_approve then 'approved ✓' else 'rejected' end,
    '"' || r.target_label || '"' || case when not p_approve then ': ' || trim(p_remark)
                                         when r.entity = 'refund' then ' is approved and sent to Razorpay.'
                                         else ' is now live.' end,
    private.request_link(r.req_no));
  return case when p_approve then 'approved' else 'rejected' end;
end $$;
revoke all on function public.admin_decide_request(bigint, boolean, text) from public, anon;
grant execute on function public.admin_decide_request(bigint, boolean, text) to authenticated;

create or replace function public.site_cache_version()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select value from private.app_settings where key = 'cache_version'), '0')
$$;
revoke all on function public.site_cache_version() from public;
grant execute on function public.site_cache_version() to anon, authenticated;

create or replace function public.admin_refresh_cache()
returns text language plpgsql security definer set search_path = '' as $$
declare v text := to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISSMS');
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  insert into private.app_settings (key, value) values ('cache_version', v)
  on conflict (key) do update set value = excluded.value;
  perform private.log('refreshed', 'site', 'cache', 'Cache refreshed for everyone', jsonb_build_object('version', v));
  return v;
end $$;
revoke all on function public.admin_refresh_cache() from public, anon;
grant execute on function public.admin_refresh_cache() to authenticated;
