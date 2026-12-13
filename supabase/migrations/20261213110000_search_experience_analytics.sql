-- Extend aggregate-only site analytics for search referrals, confirmed booking actions and CLS (score × 1000).
-- No IDs, raw URLs, search terms, referrer strings or new privileged roles.
begin;
alter table private.site_usage_daily drop constraint if exists site_usage_daily_metric_check;
alter table private.site_usage_daily add constraint site_usage_daily_metric_check check
  (metric in ('page_view','lcp_ms','interaction_ms','cls_milli','referral_search','referral_ai','booking_request','booking_payment'));
create or replace function public.record_site_metric(p_route text,p_metric text,p_milliseconds integer default null)
returns void language plpgsql security definer set search_path='' as $$
declare n integer; slow integer;
begin
  if p_route is null or p_route not in ('home','explore','event','plans','profile','discover','past','other')
    or p_metric is null or p_metric not in ('page_view','lcp_ms','interaction_ms','cls_milli','referral_search','referral_ai','booking_request','booking_payment') then return; end if;
  if p_metric in ('page_view','referral_search','referral_ai','booking_request','booking_payment') then
    if p_milliseconds is not null then return; end if;
    n:=0;slow:=0;
  else
    if p_milliseconds is null or p_milliseconds not between 0 and 60000 then return; end if;
    n:=p_milliseconds;
    slow:=case when (p_metric='lcp_ms' and n>2500) or (p_metric='interaction_ms' and n>200) or (p_metric='cls_milli' and n>100) then 1 else 0 end;
  end if;
  insert into private.site_usage_daily(day,route,metric,sample_count,total_ms,slow_count)
  values ((now() at time zone 'Asia/Kolkata')::date,p_route,p_metric,1,n,slow)
  on conflict(day,route,metric) do update
    set sample_count=private.site_usage_daily.sample_count+1,
        total_ms=private.site_usage_daily.total_ms+excluded.total_ms,
        slow_count=private.site_usage_daily.slow_count+excluded.slow_count
    where private.site_usage_daily.sample_count<100000;
end $$;
revoke all on function public.record_site_metric(text,text,integer) from public,anon,authenticated;
grant execute on function public.record_site_metric(text,text,integer) to anon,authenticated;

create or replace function public.site_usage_summary(p_days integer default 30)
returns table(day date,route text,metric text,sample_count integer,average_ms numeric,slow_count integer)
language plpgsql security definer set search_path='' stable as $$
begin
  if not coalesce(private.is_admin(),false) then raise exception 'Main admin required' using errcode='42501'; end if;
  return query select a.day,a.route,a.metric,a.sample_count,
    case when a.metric in ('page_view','referral_search','referral_ai','booking_request','booking_payment') then null::numeric else round(a.total_ms::numeric/a.sample_count,1) end,
    a.slow_count from private.site_usage_daily a
    where a.day >= (now() at time zone 'Asia/Kolkata')::date - (least(greatest(coalesce(p_days,30),1),90)-1)
    order by a.day desc,a.route,a.metric;
end $$;
revoke all on function public.site_usage_summary(integer) from public,anon,authenticated;
grant execute on function public.site_usage_summary(integer) to authenticated;

commit;
