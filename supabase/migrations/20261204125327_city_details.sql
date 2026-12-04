-- City presentation and geo metadata for the database-managed city catalog.
alter table public.cities add column if not exists description text not null default '';
alter table public.cities add column if not exists image_url text;
alter table public.cities add column if not exists latitude double precision;
alter table public.cities add column if not exists longitude double precision;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cities_image_url_https_or_local') then
    alter table public.cities add constraint cities_image_url_https_or_local
      check (image_url is null or image_url ~* '^https://' or image_url ~ '^/');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cities_geo_pair_valid') then
    alter table public.cities add constraint cities_geo_pair_valid
      check ((latitude is null) = (longitude is null) and
        (latitude is null or (latitude between -90 and 90 and longitude between -180 and 180)));
  end if;
end $$;

update public.cities set description = coalesce(nullif(description, ''), 'A warm, creative city for chai, conversations and new plans.'), latitude = coalesce(latitude, 23.0225), longitude = coalesce(longitude, 72.5714)
where slug = 'ahmedabad';
update public.cities set description = coalesce(nullif(description, ''), 'A colourful old city with lively streets, cafés and easy-going meetups.'), latitude = coalesce(latitude, 26.9124), longitude = coalesce(longitude, 75.7873)
where slug = 'jaipur';

do $$ begin
  begin alter publication supabase_realtime add table public.cities; exception when duplicate_object then null; end;
end $$;
alter table public.cities replica identity full;
