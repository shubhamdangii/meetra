-- Private, first-party source/city attribution. No raw URLs, search terms or visitor identifiers.
create table private.conversion_visits (
  day date not null, city text not null, source text not null, visits integer not null default 1 check (visits between 1 and 100000),
  primary key (day,city,source)
);
create table private.conversion_signups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  day date not null, city text not null, source text not null
);
create table private.conversion_requests (
  request_id bigint primary key references public.plan_requests(id) on delete cascade,
  day date not null, city text not null, source text not null
);
alter table private.conversion_visits enable row level security;
alter table private.conversion_signups enable row level security;
alter table private.conversion_requests enable row level security;
revoke all on private.conversion_visits,private.conversion_signups,private.conversion_requests from public,anon,authenticated;

create function private.conversion_source(p_source text) returns text language sql immutable set search_path='' as $$
  select case when p_source in ('google','other_search','chatgpt','gemini','perplexity','other_ai','district','bookmyshow','social','whatsapp','referral','direct_unknown') then p_source else 'direct_unknown' end
$$;
create function private.conversion_city(p_city text) returns text language sql stable set search_path='' as $$
  select coalesce((select c.slug from public.cities c where c.slug=p_city and c.is_live limit 1),'unknown')
$$;
revoke all on function private.conversion_source(text),private.conversion_city(text) from public,anon,authenticated;

create function public.record_conversion_visit(p_city text,p_source text) returns void
language sql security definer set search_path='' as $$
  insert into private.conversion_visits(day,city,source) values ((now() at time zone 'Asia/Kolkata')::date,private.conversion_city(p_city),private.conversion_source(p_source))
  on conflict(day,city,source) do update set visits=private.conversion_visits.visits+1 where private.conversion_visits.visits<100000
$$;
create function public.record_conversion_signup(p_city text,p_source text) returns void
language sql security definer set search_path='' as $$
  insert into private.conversion_signups(user_id,day,city,source)
  select a.id,(a.created_at at time zone 'Asia/Kolkata')::date,private.conversion_city(p_city),private.conversion_source(p_source)
  from auth.users a where a.id=auth.uid() and a.created_at >= now()-interval '30 minutes'
  on conflict(user_id) do nothing
$$;
create function public.record_conversion_request(p_request_id bigint,p_source text) returns void
language sql security definer set search_path='' as $$
  insert into private.conversion_requests(request_id,day,city,source)
  select r.id,(now() at time zone 'Asia/Kolkata')::date,private.conversion_city(p.city_slug),private.conversion_source(p_source)
  from public.plan_requests r join public.users u on u.id=r.user_id
  join public.custom_plans p on coalesce(nullif(p.plan_ref,''),'x'||p.id::text)=r.plan_ref
  where u.auth_id=auth.uid() and r.id=p_request_id and r.updated_at >= now()-interval '15 minutes'
    and r.status in ('pending','approved','waitlisted','attended')
  on conflict(request_id) do nothing
$$;
create function public.conversion_summary(p_city text default null) returns table(city text,source text,visits bigint,signups bigint,requests bigint,confirmed bigint,paid bigint)
language plpgsql stable security definer set search_path='' as $$
declare cutoff date := (now() at time zone 'Asia/Kolkata')::date-29;
begin
  if not coalesce(private.is_admin(),false) then raise exception 'Main admin required' using errcode='42501'; end if;
  return query
    with metrics as (
      select v.city,v.source,sum(v.visits)::bigint as visits,0::bigint as signups,0::bigint as requests,0::bigint as confirmed,0::bigint as paid
      from private.conversion_visits v where v.day>=cutoff group by v.city,v.source
      union all
      select s.city,s.source,0,count(*),0,0,0 from private.conversion_signups s where s.day>=cutoff group by s.city,s.source
      union all
      select a.city,a.source,0,0,count(*),
        count(*) filter(where r.status in ('approved','attended') and (p.price_type='free' or p.price<=0 or r.paid_at is not null) and r.refund_status is null),
        count(*) filter(where r.status in ('approved','attended') and r.paid_at is not null and r.refund_status is null)
      from private.conversion_requests a join public.plan_requests r on r.id=a.request_id
      join public.custom_plans p on coalesce(nullif(p.plan_ref,''),'x'||p.id::text)=r.plan_ref
      where a.day>=cutoff group by a.city,a.source
    )
    select m.city,m.source,sum(m.visits)::bigint,sum(m.signups)::bigint,sum(m.requests)::bigint,sum(m.confirmed)::bigint,sum(m.paid)::bigint
    from metrics m where p_city is null or m.city=p_city group by m.city,m.source order by sum(m.visits) desc,m.city,m.source;
end $$;
revoke all on function public.record_conversion_visit(text,text),public.record_conversion_signup(text,text),public.record_conversion_request(bigint,text),public.conversion_summary(text) from public,anon,authenticated;
grant execute on function public.record_conversion_visit(text,text) to anon,authenticated;
grant execute on function public.record_conversion_signup(text,text),public.record_conversion_request(bigint,text),public.conversion_summary(text) to authenticated;
