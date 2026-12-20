-- Verified admin identities can see aggregate badge counts before MFA.
-- Precise timestamps and the underlying queues still require the admin session.
create or replace function private.admin_mobile_inbox_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  admin_user uuid;
  is_main boolean;
  is_unlocked boolean;
  assigned_cities text[];
  local_today date := (now() at time zone 'Asia/Kolkata')::date;
  since_midnight timestamptz := local_today::timestamp at time zone 'Asia/Kolkata';
  result jsonb;
begin
  if auth.uid() is null or not private.admin_team_identity() then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  admin_user := private.current_user_id();
  is_main := private.admin_main_identity();
  is_unlocked := private.is_team();
  assigned_cities := array(select ca.city_slug from public.city_admins ca where ca.user_id=admin_user);

  select jsonb_build_object(
    'unlocked', is_unlocked,
    'seats', (select jsonb_build_object('count',count(*),'oldest_at',case when is_unlocked then min(r.created_at) end)
      from public.plan_requests r join public.users u on u.id=r.user_id
      left join public.custom_plans c on c.plan_ref=r.plan_ref
      where r.status='pending' and (is_main or private.plan_city(r.plan_ref)=any(assigned_cities))
        and coalesce(c.starts_on,to_date(substring(r.plan_ref from '([0-9]{8})$'),'YYYYMMDD')) >= local_today),
    'hosts', (select jsonb_build_object('count',count(*),'oldest_at',case when is_unlocked then min(a.created_at) end)
      from public.host_applications a join public.users u on u.id=a.user_id
      where a.status in ('applied','shortlisted','waitlisted') and (is_main or a.city_slug=any(assigned_cities))
        and not exists (select 1 from public.admin_requests r
          where r.entity='host' and r.action='create' and r.status='pending' and r.new_value->>'application_id'=a.id::text))
  ) into result;
  if is_main then
    result := result || jsonb_build_object(
      'approvals', (select jsonb_build_object('count',count(*),'oldest_at',case when is_unlocked then min(created_at) end)
        from public.admin_requests where status='pending' and maker_id<>admin_user),
      'members', (select jsonb_build_object('count',count(*),'oldest_at',null)
        from auth.users where created_at>=since_midnight)
    );
  end if;
  return result;
end $$;
