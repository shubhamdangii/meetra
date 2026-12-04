-- Discover cards need public aggregate totals for both choices. No participant data is returned.
-- Drop/recreate because PostgreSQL does not allow changing a function's TABLE return type in place.
begin;

drop function if exists public.plan_counts(text[]);

create function public.plan_counts(p_refs text[])
returns table (
  plan_ref text,
  approved_seats int,
  waitlisted int,
  interested int,
  skipped int
)
language plpgsql
stable
security definer
set search_path = '' as $$
begin
  if cardinality(p_refs) > 300 then
    raise exception 'Ask for at most 300 plans at a time'
      using errcode = 'program_limit_exceeded';
  end if;

  return query
  select r.ref,
         coalesce((
           select sum(pr.party_size)::int
           from public.plan_requests pr
           where pr.plan_ref = r.ref
             and pr.status in ('approved', 'attended')
         ), 0),
         coalesce((
           select count(*)::int
           from public.plan_requests pr
           where pr.plan_ref = r.ref
             and pr.status = 'waitlisted'
         ), 0),
         coalesce((
           select count(*)::int
           from public.plan_interest pi
           where pi.plan_ref = r.ref
             and pi.reaction = 'interested'
         ), 0),
         coalesce((
           select count(*)::int
           from public.plan_interest pi
           where pi.plan_ref = r.ref
             and pi.reaction = 'skip'
         ), 0)
  from unnest(p_refs) as r(ref);
end
$$;

revoke all on function public.plan_counts(text[]) from public;
grant execute on function public.plan_counts(text[]) to anon, authenticated;

commit;
