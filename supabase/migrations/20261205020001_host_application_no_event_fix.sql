-- Migration 20261205020001 (part of the approved short host application, 5 Dec 2026):
-- 20261205020000 still asked for an event title when no event was given. A title is now checked only
-- when the applicant actually describes a new event (old-style applications).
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
      elsif new.new_event is not null and char_length(trim(coalesce(new.new_event ->> 'title', ''))) < 3 then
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
