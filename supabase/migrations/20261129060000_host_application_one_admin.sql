-- Host applications: any ONE main admin approves, and the host is active at once.
-- Before: "Approve as host" made a request that the OTHER main admin had to approve (maker-checker).
-- Unchanged: Hosts > "Add host" (without an application), host edits, deactivate and remove still need the other admin.
-- Rollback: re-run admin_approve_host_application from 20261126000000_event_types_location_host_pick.sql.
create or replace function public.admin_approve_host_application(p_app_id bigint, p_note text default null,
  p_plan_id bigint default null, p_new_event jsonb default null, p_skip_event boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare a public.host_applications; u public.users; p public.user_private; em text; payload jsonb; c public.custom_plans; nid bigint; old_req text;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into a from public.host_applications where id = p_app_id for update;   -- two admins at once: the second one waits, then sees 'already a host'
  if not found then raise exception 'Application not found'; end if;
  if a.status in ('rejected', 'withdrawn') then raise exception 'This application is %', a.status; end if;
  if exists (select 1 from public.host_profiles h where h.user_id = a.user_id and h.deleted_at is null) then
    raise exception 'This member is already a host';
  end if;
  -- an old request from before this change (it still waits for the other admin): withdraw that one first
  select r.req_no into old_req from public.admin_requests r where r.entity = 'host' and r.action = 'create' and r.status = 'pending'
    and (r.new_value ->> 'application_id')::bigint = p_app_id limit 1;
  if old_req is not null then raise exception '% is still waiting for the other admin. Withdraw it in Approvals, then approve again.', old_req; end if;
  select * into u from public.users where id = a.user_id;
  select * into p from public.user_private where user_id = a.user_id;
  select lower(au.email) into em from auth.users au where au.id = u.auth_id;
  payload := jsonb_build_object(
    'name', coalesce(nullif(split_part(coalesce(p.full_name, ''), ' ', 1), ''), u.display_name),
    'city_slug', a.city_slug,
    'bio', left(coalesce(nullif(u.bio, ''), a.pitch, ''), 400),
    'photo_url', u.avatar_url,
    'phone', p.phone,
    'email', coalesce(p.email, em),
    'instagram', nullif(regexp_replace(coalesce(p.instagram_url, ''), '^https://(www\.)?instagram\.com/|/$', '', 'g'), ''),
    'gallery', '[]'::jsonb,
    'user_id', a.user_id,
    'application_id', a.id);
  if p_skip_event then
    payload := payload || jsonb_build_object('event_choice', 'none');
  elsif p_new_event is not null then
    if char_length(trim(coalesce(p_new_event ->> 'title', ''))) < 3 then raise exception 'The new event needs a title'; end if;
    payload := payload || jsonb_build_object('event_choice', 'new', 'new_event', (p_new_event - 'host_id') || jsonb_build_object('city_slug', a.city_slug));
  elsif p_plan_id is not null then
    select * into c from public.custom_plans where id = p_plan_id;
    if not found or c.deleted_at is not null or c.host_id is not null then raise exception 'That event already has a host. Pick another.'; end if;
    if c.city_slug <> a.city_slug then raise exception 'That event is in %, the host is in %', c.city_slug, a.city_slug; end if;
    payload := payload || jsonb_build_object('event_choice', 'existing', 'assign_plan_id', c.id,
      'assign_event', c.title || ' · ' || to_char(c.starts_at at time zone 'Asia/Kolkata', 'DD Mon, FMHH12:MI AM'));
  end if;
  -- One main admin is enough for a host application (owner's decision, 29 Nov): make the host now, no second approval.
  nid := private.apply_host('create', null, payload);
  perform private.log('approved', 'host', nid::text,
    'Host application approved: ' || (payload ->> 'name') || ' (one main admin, no second approval)',
    jsonb_build_object('application_id', a.id, 'event_choice', coalesce(payload ->> 'event_choice', 'applicant'), 'note', nullif(trim(p_note), '')));
  return payload ->> 'name';
end $$;

revoke all on function public.admin_approve_host_application(bigint, text, bigint, jsonb, boolean) from public, anon;
grant execute on function public.admin_approve_host_application(bigint, text, bigint, jsonb, boolean) to authenticated;
