-- Rank the city’s ideas by each voter’s latest swipe within a rolling 30-day window.
-- Older swipe records are retained.
create or replace function public.discover_swipe_counts(p_refs text[])
returns table(plan_ref text,positive_votes bigint) language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce(cardinality(p_refs),0)>300 then raise exception 'At most 300 plans'; end if;
  return query with latest as (
    select distinct on(pi.plan_ref,coalesce('u:'||pi.user_id::text,'d:'||pi.device_id::text))
      pi.plan_ref,coalesce('u:'||pi.user_id::text,'d:'||pi.device_id::text) actor,pi.swipe_direction
    from public.plan_interest pi
    where pi.plan_ref=any(p_refs)
      and pi.swiped_at >= now() - interval '720 hours'
    order by pi.plan_ref,coalesce('u:'||pi.user_id::text,'d:'||pi.device_id::text),pi.swiped_at desc,pi.device_id
  ) select r.ref,count(l.actor) from (select distinct unnest(p_refs) ref) r
    left join latest l on l.plan_ref=r.ref and l.swipe_direction='right'
    group by r.ref order by count(l.actor) desc,r.ref asc;
end $$;
