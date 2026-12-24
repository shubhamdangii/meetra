-- The mobile sheet receives only counts and oldest timestamps.
-- The same admin/session and city checks protect the underlying review queues.
create function private.admin_mobile_inbox_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  is_main boolean;
  since_midnight timestamptz := date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  result jsonb;
begin
  if auth.uid() is null or not private.is_team() then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  is_main := private.is_admin();
  select jsonb_build_object(
    'seats', (select jsonb_build_object('count',count(*),'oldest_at',min(r.created_at))
      from public.plan_requests r join public.users u on u.id=r.user_id
      left join public.custom_plans c on c.plan_ref=r.plan_ref
      where r.status='pending' and private.can_manage_plan(r.plan_ref)
        and coalesce(c.starts_on,to_date(substring(r.plan_ref from '([0-9]{8})$'),'YYYYMMDD')) >= (now() at time zone 'Asia/Kolkata')::date),
    'hosts', (select jsonb_build_object('count',count(*),'oldest_at',min(a.created_at))
      from public.host_applications a join public.users u on u.id=a.user_id
      where a.status in ('applied','shortlisted','waitlisted') and private.is_city_admin(a.city_slug)
        and not exists (select 1 from public.admin_requests r
          where r.entity='host' and r.action='create' and r.status='pending' and r.new_value->>'application_id'=a.id::text))
  ) into result;
  if is_main then
    result := result || jsonb_build_object(
      'approvals', (select jsonb_build_object('count',count(*),'oldest_at',min(created_at))
        from public.admin_requests where status='pending' and maker_id<>private.current_user_id()),
      'members', (select jsonb_build_object('count',count(*),'oldest_at',null)
        from auth.users where created_at>=since_midnight)
    );
  end if;
  return result;
end $$;

revoke all on function private.admin_mobile_inbox_counts() from public, anon, authenticated;
grant execute on function private.admin_mobile_inbox_counts() to authenticated;

create function public.admin_mobile_inbox()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.admin_mobile_inbox_counts()
$$;
revoke all on function public.admin_mobile_inbox() from public, anon, authenticated;
grant execute on function public.admin_mobile_inbox() to authenticated;

create or replace function public.admin_user_directory(p_search text default '', p_role text default 'all', p_offset integer default 0, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.is_admin() then raise exception 'Main admin required' using errcode='42501'; end if;
  if p_role is null or p_role not in ('all','user','host','sub_admin','main_admin','no_profile','restore','today') or
     p_offset is null or p_offset < 0 or p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Invalid directory filter' using errcode='22023';
  end if;
  with directory as (
    select a.id as auth_id,u.id as user_id,coalesce(p.full_name,u.display_name,'Unfinished profile') as name,
      a.email,a.email_confirmed_at is not null as email_verified,u.city_slug,u.profile_score,
      a.created_at,a.last_sign_in_at,coalesce(u.is_banned,false) as banned,
      h.id as host_id,h.status as host_status,
      (u.id is not null and not u.is_banned and a.email_confirmed_at is not null
        and exists(select 1 from public.main_admin_emails m where m.email=lower(a.email))
        and (not private.admin_security_enforced() or exists(select 1 from private.admin_identity_bindings b where b.auth_id=a.id and b.email=lower(a.email)))) as main_admin,
      array(select c.city_slug from public.city_admins c where c.user_id=u.id order by c.city_slug) as admin_cities,
      case when h.id is null and u.id is not null and a.email_confirmed_at is not null and not u.is_banned then
        (select case when count(*)=1 then min(x.id) end from public.host_profiles x
         where x.account_reapproval_required and x.deleted_at is null and x.account_reapproval_email=lower(a.email))
      end as restore_host_id
    from auth.users a left join public.users u on u.auth_id=a.id
    left join public.user_private p on p.user_id=u.id
    left join public.host_profiles h on h.user_id=u.id and h.deleted_at is null
  ), filtered as (
    select * from directory d where
      (coalesce(trim(p_search),'')='' or strpos(lower(concat_ws(' ',d.name,d.email,d.auth_id::text)),lower(left(trim(p_search),200)))>0)
      and (p_role='all'
        or (p_role='today' and created_at >= date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
        or (p_role='main_admin' and main_admin)
        or (p_role='sub_admin' and cardinality(admin_cities)>0)
        or (p_role='host' and host_id is not null)
        or (p_role='user' and user_id is not null and not main_admin and cardinality(admin_cities)=0 and host_id is null)
        or (p_role='no_profile' and user_id is null)
        or (p_role='restore' and restore_host_id is not null))
  ), page as (
    select * from filtered order by created_at desc nulls last,auth_id limit p_limit offset p_offset
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc nulls last,p.auth_id) from page p),'[]'::jsonb))
  into result;
  return result;
end $$;

create or replace function public.admin_approvals_page(p_status text,p_kind text,p_query text,p_page int,p_focus text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
 if not private.is_admin() then raise exception 'Main admins only' using errcode='insufficient_privilege'; end if;
 return (
 with base as materialized (
 select r.id,r.req_no,r.entity,r.action,r.target_id,r.target_label,r.old_value,r.new_value,r.status,r.maker_id,
 private.user_name(r.maker_id) maker_name,r.maker_note,private.user_name(r.checker_id) checker_name,r.checker_remark,
 r.resubmits,r.created_at,r.decided_at,r.maker_id=private.current_user_id() mine
 from public.admin_requests r
 ), matching as (
 select * from base where (coalesce(p_kind,'')='' or entity=p_kind)
 and (coalesce(p_status,'all')='all' or status=p_status or (p_status='waiting_for_me' and status='pending' and not mine))
 and (coalesce(p_query,'')='' or strpos(lower(concat_ws(' ',req_no,target_label,maker_name,entity,action,status,
 case action when 'create' then 'New' when 'update' then 'Change' when 'delete' then 'Remove' when 'add_sub_admin' then 'Add sub-admin' when 'remove_sub_admin' then 'Remove sub-admin' else action end,
 case entity when 'refund' then 'payment payments' else entity end)),lower(p_query))>0)
 )
 select jsonb_build_object(
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by (status='pending') desc,created_at desc,id desc) from (select * from matching order by (status='pending') desc,created_at desc,id desc limit 10 offset greatest(p_page-1,0)::bigint*10) x),'[]'::jsonb),
 'total',(select count(*) from matching),
 'counts',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from base where coalesce(p_kind,'')='' or entity=p_kind group by status) a)
   || jsonb_build_object('waiting_for_me',(select count(*) from base where status='pending' and not mine and (coalesce(p_kind,'')='' or entity=p_kind))),
 'kinds',(select coalesce(jsonb_object_agg(entity,n),'{}') from (select entity,count(*) n from base group by entity) a),
 'all_count',(select count(*) from base),
 'focus',(select to_jsonb(b) from base b where req_no=p_focus limit 1)
 ));
end $$;
