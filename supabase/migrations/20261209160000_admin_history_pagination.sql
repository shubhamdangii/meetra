-- Read-only paged admin queries. Existing APIs remain intact for other screens.
create or replace function public.admin_seat_requests_page(
 p_from date, p_to date, p_city text, p_host_refs text[], p_event text,
 p_status text, p_score int, p_query text, p_query_refs text[], p_page int, p_expired_page int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
 if not private.is_team() then raise exception 'Team only' using errcode='insufficient_privilege'; end if;
 return (
 with base as materialized (
  select r.id as request_id, r.plan_ref, d.day as plan_date, coalesce(cp.city_slug, private.plan_city(r.plan_ref)) as city_slug, u.display_name, p.full_name, u.avatar_url, p.phone,
         p.instagram_url, p.linkedin_url, u.occupation, u.profile_score, p.phone_verified_at is not null as phone_verified, p.email_verified_at is not null as email_verified,
         r.status, r.party_size, r.icebreaker, r.created_at as requested_at, r.decided_at, r.paid_amount, r.paid_at, r.refund_status,
         (r.auto_closed_at is not null and r.status = 'declined') as expired, cp.title as event_title
  from public.plan_requests r
  join public.users u on u.id = r.user_id
  left join public.user_private p on p.user_id = u.id
  left join public.custom_plans cp on cp.plan_ref = r.plan_ref
  cross join lateral (select coalesce(cp.starts_on, to_date(substring(r.plan_ref from '([0-9]{8})$'), 'YYYYMMDD')) as day) d
  where private.can_manage_plan(r.plan_ref)
    and (p_from is null or d.day >= p_from) and (p_to is null or d.day <= p_to)

 ), ranked as (
 select b.*, case when status='waitlisted' then count(*) filter (where status='waitlisted') over(partition by plan_ref order by requested_at,request_id) end as line_no
 from base b
 ), scoped as materialized (
 select * from ranked where (p_city is null or city_slug=p_city)
 and (p_host_refs is null or plan_ref=any(p_host_refs))
 ), matching as materialized (
 select * from scoped where (p_event is null or plan_ref=p_event)
 and (p_score is null or profile_score>=p_score)
 and (coalesce(p_query,'')='' or plan_ref=any(coalesce(p_query_refs,'{}'::text[])) or strpos(lower(concat_ws(' ',display_name,full_name,request_id,plan_ref,event_title,city_slug)),lower(p_query))>0)
 ), selected as materialized (
 select * from matching where case p_status
 when 'expired' then expired
 when 'declined' then status='declined' and not expired
 when 'confirmed_seats' then status in ('approved','attended')
 when 'noncancelled' then status<>'cancelled'
 else coalesce(p_status,'')='' or status=p_status end
 ), active as (select * from selected where not expired or p_status='expired'),
 expired_rows as (select * from selected where expired and p_status is distinct from 'expired')
 select jsonb_build_object(
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by requested_at,request_id) from (select * from active order by requested_at,request_id limit 10 offset greatest(p_page-1,0)::bigint*10) x),'[]'::jsonb),
 'expired_items',coalesce((select jsonb_agg(to_jsonb(x) order by requested_at,request_id) from (select * from expired_rows order by requested_at,request_id limit 10 offset greatest(p_expired_page-1,0)::bigint*10) x),'[]'::jsonb),
 'total',(select count(*) from active),'expired_total',(select count(*) from expired_rows),
 'requested_seats',(select coalesce(sum(party_size),0) from selected),
 'confirmed_seats',(select coalesce(sum(party_size),0) from active where status in ('approved','attended')),
 'counts',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from matching where not expired group by status) a),
 'all_count',(select count(*) from matching where not expired),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by d,ref) from (select plan_ref ref,min(plan_date) d,count(*) filter(where status<>'cancelled') n from scoped group by plan_ref) e),'[]'::jsonb)
 ));
end $$;
revoke all on function public.admin_seat_requests_page(date,date,text,text[],text,text,int,text,text[],int,int) from public,anon;
grant execute on function public.admin_seat_requests_page(date,date,text,text[],text,text,int,text,text[],int,int) to authenticated;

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
 and (coalesce(p_status,'all')='all' or status=p_status)
 and (coalesce(p_query,'')='' or strpos(lower(concat_ws(' ',req_no,target_label,maker_name,entity,action,status,
 case action when 'create' then 'New' when 'update' then 'Change' when 'delete' then 'Remove' when 'add_sub_admin' then 'Add sub-admin' when 'remove_sub_admin' then 'Remove sub-admin' else action end,
 case entity when 'refund' then 'payment payments' else entity end)),lower(p_query))>0)
 )
 select jsonb_build_object(
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by (status='pending') desc,created_at desc,id desc) from (select * from matching order by (status='pending') desc,created_at desc,id desc limit 10 offset greatest(p_page-1,0)::bigint*10) x),'[]'::jsonb),
 'total',(select count(*) from matching),
 'counts',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from base where coalesce(p_kind,'')='' or entity=p_kind group by status) a),
 'kinds',(select coalesce(jsonb_object_agg(entity,n),'{}') from (select entity,count(*) n from base group by entity) a),
 'all_count',(select count(*) from base),
 'focus',(select to_jsonb(b) from base b where req_no=p_focus limit 1)
 ));
end $$;
revoke all on function public.admin_approvals_page(text,text,text,int,text) from public,anon;
grant execute on function public.admin_approvals_page(text,text,text,int,text) to authenticated;
