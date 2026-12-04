-- Undo migration 20261205000000 (city activation time and NEW badge). City rows and their events stay.
drop function if exists public.admin_city_usage(); drop function if exists public.is_new(public.cities);
drop index if exists public.cities_name_unique; drop trigger if exists cities_activated on public.cities;
drop function if exists private.cities_set_activated(); alter table public.cities drop column if exists activated_at;
delete from supabase_migrations.schema_migrations where version = '20261205000000';
