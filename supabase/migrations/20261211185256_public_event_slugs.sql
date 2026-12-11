-- Stable human-readable URLs, separate from the internal refs used by bookings.
create table public.event_public_links (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  plan_id bigint unique references public.custom_plans(id) on delete set null
);

alter table public.event_public_links enable row level security;
revoke all on public.event_public_links from public, anon, authenticated;
grant select (slug, plan_id) on public.event_public_links to anon, authenticated;
create policy event_public_links_read on public.event_public_links
  for select to anon, authenticated using (
    exists (
      select 1 from public.custom_plans plan
      join public.cities city on city.slug = plan.city_slug
      where plan.id = event_public_links.plan_id and plan.status = 'approved'
        and plan.is_active and plan.deleted_at is null and city.is_live
    )
  );

create function private.reserve_event_slug(p_id bigint, p_title text, p_city text)
returns void language plpgsql set search_path = '' as $$
declare
  stem text := btrim(left(regexp_replace(lower(p_title), '[^a-z0-9]+', '-', 'g'), 72), '-');
  city text := btrim(left(regexp_replace(lower(coalesce(p_city, '')), '[^a-z0-9]+', '-', 'g'), 32), '-');
  candidate text;
  suffix integer := 1;
begin
  if exists (select 1 from public.event_public_links where plan_id = p_id) then return; end if;
  if stem is null or stem = '' then stem := 'meetup'; end if;
  if stem ~ '^x[0-9]+-' then stem := 'meetup-' || stem; end if;

  loop
    candidate := case
      when suffix = 1 then stem
      when suffix = 2 and city <> '' and stem <> city then stem || '-' || city
      else stem || '-' || suffix
    end;
    insert into public.event_public_links (slug, plan_id) values (candidate, p_id)
      on conflict do nothing;
    if found or exists (select 1 from public.event_public_links where plan_id = p_id) then return; end if;
    suffix := suffix + 1;
  end loop;
end
$$;

create function private.assign_public_event_slug()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and new.is_active and new.deleted_at is null
    and not private.event_test_title(new.title) then
    perform private.reserve_event_slug(new.id, new.title, new.city_slug);
  end if;
  return new;
end
$$;

revoke all on function private.reserve_event_slug(bigint, text, text), private.assign_public_event_slug()
  from public, anon, authenticated;

-- Prefer upcoming occurrences for the unqualified slug during the initial import.
do $$
declare plan record;
begin
  for plan in
    select id, title, city_slug from public.custom_plans
    where status = 'approved' and is_active and deleted_at is null and not private.event_test_title(title)
    order by (ends_at > now()) desc nulls last, starts_at asc nulls last, id
  loop
    perform private.reserve_event_slug(plan.id, plan.title, plan.city_slug);
  end loop;
end
$$;

create trigger custom_plans_public_event_slug
after insert or update of status, is_active, deleted_at, title on public.custom_plans
for each row execute function private.assign_public_event_slug();
