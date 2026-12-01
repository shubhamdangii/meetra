-- Admin dashboard with a time range and a city (owner, 2 Dec 2026). Everything on the dashboard follows both filters:
-- events by their start date (India time), seat requests by the date of their event.
-- Simple shape: a few numbers, requests per day, request status, the next events with seats filled, hosts by rating.
-- The old admin_dashboard() stays for now (nothing else uses it after this change).
-- Rollback: drop function public.admin_dashboard_range(date, date, text);

create or replace function public.admin_dashboard_range(p_from date, p_to date, p_city text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare j jsonb; f date := coalesce(p_from, (now() at time zone 'Asia/Kolkata')::date); t date := coalesce(p_to, f);
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  if t < f then raise exception 'The end date is before the start date'; end if;
  if t - f > 120 then raise exception 'Pick at most 4 months'; end if;
  with ev as (select c.*, (c.starts_at at time zone 'Asia/Kolkata')::date d,
                case when c.status = 'approved' and not c.is_active and c.ends_at >= now() then 'inactive' else private.event_display_status(c) end ds,
                coalesce((select sum(pr.party_size) from public.plan_requests pr where pr.plan_ref = c.plan_ref and pr.status in ('approved', 'attended')), 0)::int booked
              from public.custom_plans c
              where c.deleted_at is null and (p_city is null or c.city_slug = p_city)
                and (c.starts_at at time zone 'Asia/Kolkata')::date between f and t),
       rq as (select pr.*, coalesce(cp.city_slug, private.plan_city(pr.plan_ref)) city,
                coalesce(cp.starts_on, to_date(substring(pr.plan_ref from '([0-9]{8})$'), 'YYYYMMDD')) d
              from public.plan_requests pr left join public.custom_plans cp on cp.plan_ref = pr.plan_ref)
  select jsonb_build_object(
    'from', f, 'to', t,
    'events', jsonb_build_object(
       'live', (select count(*) from ev where ds = 'active'),
       'upcoming', (select count(*) from ev where ds = 'active' and starts_at > now()),
       'completed', (select count(*) from ev where ds = 'completed'),
       'hidden', (select count(*) from ev where ds = 'inactive'),
       'no_host', (select count(*) from ev where ds = 'active' and host_id is null),
       'seats', (select coalesce(sum(seats), 0) from ev where ds in ('active', 'completed')),
       'booked', (select coalesce(sum(booked), 0) from ev where ds in ('active', 'completed'))),
    'requests', (select jsonb_build_object(
       'total', count(*) filter (where status <> 'cancelled'),
       'pending', count(*) filter (where status = 'pending'),
       'confirmed', coalesce(sum(party_size) filter (where status in ('approved', 'attended')), 0),
       'waitlisted', count(*) filter (where status = 'waitlisted'),
       'declined', count(*) filter (where status = 'declined' and auto_closed_at is null),
       'expired', count(*) filter (where status = 'declined' and auto_closed_at is not null),
       'cancelled', count(*) filter (where status = 'cancelled'))
       from rq where rq.d between f and t and (p_city is null or rq.city = p_city)),
    'per_day', coalesce((select jsonb_agg(jsonb_build_object('day', g::date,
       'events', (select count(*) from ev where ev.d = g::date and ds in ('active', 'completed')),
       'requests', (select count(*) from rq where rq.d = g::date and rq.status <> 'cancelled' and (p_city is null or rq.city = p_city))) order by g)
       from generate_series(f, t, interval '1 day') g), '[]'::jsonb),
    'next', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'city', city_slug, 'starts_at', starts_at,
       'seats', seats, 'booked', booked, 'host', (select h.name from public.host_profiles h where h.id = o.host_id)) order by starts_at)
       from (select * from ev where ds = 'active' and ends_at > now() order by starts_at limit 6) o), '[]'::jsonb),
    'hosts', coalesce((select jsonb_agg(x order by (x ->> 'avg_rating')::numeric desc nulls last, (x ->> 'guests')::int desc) from (
       select jsonb_build_object('id', h.id, 'name', h.name, 'city', h.city_slug,
         'avg_rating', (select round(avg(r.rating)::numeric, 1) from public.host_reviews r where r.host_id = h.id and r.hidden_at is null),
         'reviews', (select count(*) from public.host_reviews r where r.host_id = h.id and r.hidden_at is null),
         'events', (select count(*) from ev where ev.host_id = h.id and ds in ('active', 'completed')),
         'guests', (select coalesce(sum(booked), 0) from ev where ev.host_id = h.id)) x
       from public.host_profiles h where h.deleted_at is null and h.status = 'active' and (p_city is null or h.city_slug = p_city)) s), '[]'::jsonb)
  ) into j;
  return j;
end $$;
revoke all on function public.admin_dashboard_range(date, date, text) from public, anon;
grant execute on function public.admin_dashboard_range(date, date, text) to authenticated;
