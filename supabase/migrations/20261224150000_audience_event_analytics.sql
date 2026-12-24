-- First-party audience analytics, separate from historical aggregate visits.
-- Browser-random IDs only; no IP, email, raw URL, invite token or fingerprint is collected.
create table private.audience_hits (
  hit_id uuid primary key,
  visitor_id uuid not null,
  session_id uuid not null,
  occurred_at timestamptz not null default now(),
  city text not null,
  source text not null,
  route text not null check (route in ('home','explore','event','discover','past','other')),
  event_ref text,
  kind text not null check (kind in ('view','join')),
  check ((route='event')=(event_ref is not null)),
  check (kind='view' or route='event')
);
create index audience_hits_time on private.audience_hits(occurred_at);
create index audience_hits_visitor on private.audience_hits(visitor_id,occurred_at);
create table private.audience_internal_devices (
  visitor_id uuid primary key,
  last_seen_at timestamptz not null default now()
);
alter table private.audience_hits enable row level security;
alter table private.audience_internal_devices enable row level security;
revoke all on private.audience_hits,private.audience_internal_devices from public,anon,authenticated;

-- Role identity, deliberately independent of admin MFA unlock state.
-- Reserved Minglos QA account naming convention; no specific account identifiers in source.
create function private.audience_internal_account(p_auth_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users a
    where a.id=p_auth_id and (
      (split_part(lower(a.email),'@',2)='minglos.in' and split_part(lower(a.email),'@',1) like 'qa-%')
      or exists (select 1 from public.main_admin_emails m where lower(m.email)=lower(a.email))
      or exists (select 1 from public.users u join public.city_admins ca on ca.user_id=u.id where u.auth_id=a.id)
    )
  )
$$;
revoke all on function private.audience_internal_account(uuid) from public,anon,authenticated;

-- Authenticated internal browsers are excluded across logouts and tab changes,
-- including anonymous visits already recorded on the same browser identifier.
create function public.sync_audience_device(p_visitor_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_visitor_id is null then return false; end if;
  if private.audience_internal_account(auth.uid()) then
    insert into private.audience_internal_devices(visitor_id) values(p_visitor_id)
    on conflict(visitor_id) do update set last_seen_at=now();
    return true;
  end if;
  return exists(select 1 from private.audience_internal_devices d where d.visitor_id=p_visitor_id);
end $$;
revoke all on function public.sync_audience_device(uuid) from public,anon,authenticated;
grant execute on function public.sync_audience_device(uuid) to authenticated;

create function public.record_audience_hit(
  p_hit_id uuid,p_visitor_id uuid,p_session_id uuid,p_city text,p_source text,
  p_route text,p_event_ref text,p_kind text)
returns boolean language plpgsql security definer set search_path='' as $$
declare event_city text; reported_city text;
begin
  if p_hit_id is null or p_visitor_id is null or p_session_id is null
    or p_route is null or p_route not in ('home','explore','event','discover','past','other')
    or p_kind is null or p_kind not in ('view','join') then return false; end if;
  if private.audience_internal_account(auth.uid()) then
    perform public.sync_audience_device(p_visitor_id);
    return false;
  end if;
  if exists(select 1 from private.audience_internal_devices d where d.visitor_id=p_visitor_id) then return false; end if;
  if p_route='event' then
    if p_event_ref is null or length(p_event_ref)>120 then return false; end if;
    select c.city_slug into event_city from public.custom_plans c
      where coalesce(nullif(c.plan_ref,''),'x'||c.id::text)=p_event_ref
        and c.status='approved' and c.deleted_at is null limit 1;
    if event_city is null then return false; end if;
  elsif p_event_ref is not null or p_kind='join' then return false; end if;
  reported_city:=private.conversion_city(coalesce(event_city,p_city));
  -- Basic per-browser spam guard; repeated hit IDs are idempotent.
  if (select count(*) from (select 1 from private.audience_hits a
      where a.visitor_id=p_visitor_id and a.occurred_at>=now()-interval '1 minute' limit 60) s)>=60 then return false; end if;
  insert into private.audience_hits(hit_id,visitor_id,session_id,city,source,route,event_ref,kind)
  values(p_hit_id,p_visitor_id,p_session_id,reported_city,private.conversion_source(p_source),p_route,p_event_ref,p_kind)
  on conflict(hit_id) do nothing;
  return true;
end $$;
revoke all on function public.record_audience_hit(uuid,uuid,uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.record_audience_hit(uuid,uuid,uuid,text,text,text,text,text) to anon,authenticated;

-- Today/yesterday/7/30 calendar days in IST. Counts across buckets are deduplicated independently.
-- Bookings are authoritative rows created in the selected window, not a matched visitor cohort.
create function public.audience_report(p_period text default '30',p_city text default null,p_source text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date;
  start_day date; end_day date; lo timestamptz; hi timestamptz;
begin
  if not coalesce(private.is_admin(),false) then raise exception 'Main admin required' using errcode='42501'; end if;
  start_day:=case p_period when 'today' then today when 'yesterday' then today-1 when '7' then today-6 else today-29 end;
  end_day:=case when p_period='yesterday' then today else today+1 end;
  lo:=start_day::timestamp at time zone 'Asia/Kolkata';
  hi:=end_day::timestamp at time zone 'Asia/Kolkata';
  return (
    with hits as materialized (
      select h.* from private.audience_hits h
      where h.occurred_at>=lo and h.occurred_at<hi
        and (p_city is null or h.city=p_city) and (p_source is null or h.source=p_source)
        and not exists(select 1 from private.audience_internal_devices d where d.visitor_id=h.visitor_id)
    ), views as (select * from hits where kind='view'),
    visitors as (select visitor_id,count(distinct session_id) sessions from views group by visitor_id),
    totals as (select (select count(*) from visitors) unique_visitors,
      (select count(*) from visitors where sessions>1) returning_visitors,
      count(distinct (visitor_id,session_id)) visits,count(*) page_views from views),
    group_visitors as (
      select city, case when grouping(source)=1 then 'all' else source end source,
        visitor_id,count(distinct session_id) sessions,count(*) page_views
      from views group by grouping sets((city,visitor_id),(city,source,visitor_id))
    ), groups as (
      select city,source,count(*) unique_visitors,count(*) filter(where sessions>1) returning_visitors,
        sum(sessions) visits,sum(page_views) page_views from group_visitors group by city,source
    ), event_traffic as (
      select event_ref,count(distinct visitor_id) filter(where kind='view') unique_visitors,
        count(*) filter(where kind='view') page_views,
        count(distinct visitor_id) filter(where kind='join') joiners
      from hits where event_ref is not null group by event_ref
    ), bookings as (
      select r.plan_ref,count(*) requests,count(*) filter(where private.door_eligible(r)) confirmed,
        count(*) filter(where private.door_eligible(r) and r.paid_at is not null and not r.is_complimentary) paid,
        count(*) filter(where private.door_eligible(r) and r.is_complimentary) creators,
        coalesce(sum(r.party_size) filter(where private.door_eligible(r)),0) confirmed_seats
      from public.plan_requests r join public.users u on u.id=r.user_id
      join public.custom_plans p on coalesce(nullif(p.plan_ref,''),'x'||p.id::text)=r.plan_ref
      left join private.conversion_requests a on a.request_id=r.id
      where r.created_at>=lo and r.created_at<hi and p.deleted_at is null
        and (p_city is null or p.city_slug=p_city) and (p_source is null or coalesce(a.source,'direct_unknown')=p_source)
        and not private.audience_internal_account(u.auth_id)
      group by r.plan_ref
    ), events as (
      select coalesce(t.event_ref,b.plan_ref) event_ref,p.title,p.city_slug city,p.starts_on event_date,
        coalesce(t.unique_visitors,0) unique_visitors,coalesce(t.page_views,0) page_views,coalesce(t.joiners,0) joiners,
        coalesce(b.requests,0) requests,coalesce(b.confirmed,0) confirmed,coalesce(b.paid,0) paid,
        coalesce(b.creators,0) creators,coalesce(b.confirmed_seats,0) confirmed_seats
      from event_traffic t full join bookings b on b.plan_ref=t.event_ref
      join public.custom_plans p on coalesce(nullif(p.plan_ref,''),'x'||p.id::text)=coalesce(t.event_ref,b.plan_ref)
      where p.deleted_at is null
    )
    select jsonb_build_object('totals',to_jsonb(totals),
      'groups',coalesce((select jsonb_agg(to_jsonb(g) order by g.unique_visitors desc,g.city,g.source) from groups g),'[]'::jsonb),
      'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.unique_visitors desc,e.event_date desc,e.event_ref) from events e),'[]'::jsonb),
      'signups',(select count(*) from private.conversion_signups s
        where s.day>=start_day and s.day<end_day and not private.audience_internal_account(s.user_id)
          and (p_city is null or s.city=p_city) and (p_source is null or s.source=p_source)))
    from totals
  );
end $$;
revoke all on function public.audience_report(text,text,text) from public,anon,authenticated;
grant execute on function public.audience_report(text,text,text) to authenticated;

-- Keep raw pseudonymous traffic for 90 days only. Existing analytics and all booking rows are untouched.
select cron.schedule('minglos-audience-retention','23 20 * * *',
  $job$delete from private.audience_hits where occurred_at < now()-interval '90 days';
  delete from private.audience_internal_devices where last_seen_at < now()-interval '365 days';$job$);
