-- Migration 20261205010000 (approved 5 Dec 2026).
-- The NEW badge counts only from a city's FIRST activation. Switching a city off and on again keeps
-- its first date, so it does not show NEW again. Only the database sets activated_at: a value typed in
-- by hand is ignored.
create or replace function private.cities_set_activated()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.activated_at := case when new.is_live then now() end;
  else
    new.activated_at := coalesce(old.activated_at, case when new.is_live then now() end);
  end if;
  return new;
end $$;
drop trigger if exists cities_activated on public.cities;
create trigger cities_activated before insert or update of is_live, activated_at on public.cities
  for each row execute function private.cities_set_activated();
