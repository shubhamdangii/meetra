-- Migration 20261205020000 (approved 5 Dec 2026).
-- Short host application: no event details. Reuses public.host_applications (no new table).
-- Mobile, email and Instagram are saved in the applicant's profile (public.user_private), where
-- admin_approve_host_application already reads them. Existing applications and approvals are unchanged.

-- 1. Event fields become optional (old applications keep theirs; their checks still apply when filled).
alter table public.host_applications alter column plan_title drop not null;
alter table public.host_applications alter column category drop not null;

-- 2. Rules: an application no longer needs an event; it needs the applicant's mobile number instead.
--    Everything else stays: starts as applied, one open application, not for existing hosts, only the team changes status.
create or replace function private.host_application_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.custom_plans;
begin
  if tg_op = 'UPDATE' and new.status = 'approved' and old.status <> 'approved'
     and coalesce(current_setting('meetra.applying_host', true), '') <> '1' then
    raise exception 'Use "Approve as host" so the other admin can confirm it' using errcode = 'insufficient_privilege';
  end if;
  if auth.uid() is not null and not private.is_city_admin(coalesce(new.city_slug, old.city_slug)) then
    if tg_op = 'INSERT' then
      if new.status <> 'applied' or new.team_note is not null then
        raise exception 'New applications start as applied' using errcode = 'check_violation';
      end if;
      if exists (select 1 from public.host_profiles h where h.user_id = new.user_id and h.deleted_at is null) then
        raise exception 'You''re already a minglos host. Your Host desk is on this page.' using errcode = 'check_violation';
      end if;
      -- the short application asks for no event; a mobile number in the profile is required instead
      if not exists (select 1 from public.user_private p where p.user_id = new.user_id and p.phone is not null) then
        raise exception 'Add your mobile number so the team can call you' using errcode = 'check_violation';
      end if;
      if new.plan_id is not null then
        select * into c from public.custom_plans where id = new.plan_id;
        if not found or c.deleted_at is not null or c.status <> 'approved' or c.host_id is not null or c.starts_at <= now() then
          raise exception 'That event isn''t open for a host any more. Pick another one.' using errcode = 'check_violation';
        end if;
        if c.city_slug <> new.city_slug then raise exception 'That event is in another city' using errcode = 'check_violation'; end if;
        new.new_event := null;
      elsif char_length(trim(coalesce(new.new_event ->> 'title', ''))) < 3 then
        raise exception 'Give your new event a title (at least 3 characters)' using errcode = 'check_violation';
      end if;
    elsif new.status <> old.status and new.status <> 'withdrawn' then
      raise exception 'Only the minglos team can change an application''s status' using errcode = 'insufficient_privilege';
    elsif new.team_note is distinct from old.team_note or new.user_id <> old.user_id
          or new.plan_id is distinct from old.plan_id or new.new_event is distinct from old.new_event then
      raise exception 'Only the minglos team can do that' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end $function$;

-- 3. The admin list also returns the applicant's email (profile email, else login email).
drop function if exists public.admin_host_applications();
create function public.admin_host_applications()
 RETURNS TABLE(id bigint, created_at timestamp with time zone, city_slug text, plan_title text, category text, pitch text, experience text, frequency text, group_size smallint, availability text, status text, team_note text, display_name text, full_name text, avatar_url text, phone text, instagram_url text, linkedin_url text, profile_score smallint, host_id bigint, pending_req text, plan_id bigint, plan_event text, new_event jsonb, email text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_team() then raise exception 'Team only' using errcode = 'insufficient_privilege'; end if;
  return query
  select a.id, a.created_at, a.city_slug, a.plan_title, a.category, a.pitch, a.experience, a.frequency, a.group_size, a.availability,
         a.status, a.team_note, u.display_name, p.full_name, u.avatar_url, p.phone, p.instagram_url, p.linkedin_url, u.profile_score,
         (select h.id from public.host_profiles h where h.user_id = a.user_id and h.deleted_at is null limit 1),
         (select r.req_no from public.admin_requests r where r.entity = 'host' and r.action = 'create' and r.status = 'pending'
            and (r.new_value ->> 'application_id')::bigint = a.id limit 1),
         a.plan_id,
         (select c.title || ' · ' || to_char(c.starts_at at time zone 'Asia/Kolkata', 'DD Mon, FMHH12:MI AM') from public.custom_plans c where c.id = a.plan_id),
         a.new_event,
         coalesce(p.email, (select lower(au.email) from auth.users au where au.id = u.auth_id))
  from public.host_applications a join public.users u on u.id = a.user_id left join public.user_private p on p.user_id = u.id
  where private.is_city_admin(a.city_slug)
  order by (a.status in ('rejected', 'withdrawn', 'approved')), u.profile_score desc, a.created_at;
end $function$;
revoke all on function public.admin_host_applications() from public, anon;
grant execute on function public.admin_host_applications() to authenticated;
