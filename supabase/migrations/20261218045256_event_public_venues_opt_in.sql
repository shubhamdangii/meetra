-- Explicit opt-in public venue metadata, never populated from private guest locations.
create table public.event_public_venues (
  plan_id bigint primary key references public.custom_plans(id) on delete cascade,
  venue_name text not null check (length(btrim(venue_name)) between 2 and 120),
  street_address text not null check (length(btrim(street_address)) between 5 and 240),
  locality text not null check (length(btrim(locality)) between 2 and 100),
  region text not null check (length(btrim(region)) between 2 and 100),
  postal_code text not null check (postal_code ~ '^[1-9][0-9]{5}$')
);
alter table public.event_public_venues enable row level security;
revoke all on public.event_public_venues from public, anon, authenticated;
grant select on public.event_public_venues to anon, authenticated;
grant insert, update, delete on public.event_public_venues to authenticated;
create policy venue_public_read on public.event_public_venues for select to anon,authenticated using (
  exists (select 1 from public.custom_plans p join public.cities c on c.slug=p.city_slug
    join public.event_catalog_verification() v on v.plan_ref=p.plan_ref
    where p.id=event_public_venues.plan_id and c.is_live and v.ready
      and p.ends_at>now() and p.audience='mixed')
);
create policy venue_main_admin on public.event_public_venues for all to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
