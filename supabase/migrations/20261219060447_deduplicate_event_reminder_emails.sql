-- Send at most one accepted or potentially delivered reminder per guest and event start.
-- Preserve a two-hour fallback if the 24-hour delivery failed or was never claimed.
CREATE OR REPLACE FUNCTION public.claim_event_reminder_emails()
 RETURNS TABLE(id text, token uuid, lead_hours integer, email text, title text, starts_at timestamp with time zone, ends_at timestamp with time zone, address text, meeting_point text, maps_url text, phone_missing boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from private.app_settings where key='event_reminder_email_enabled' and value='true') then return; end if;
  update private.event_reminder_emails e set state='uncertain',finished_at=now()
    where e.state='sending' and e.claimed_at < now()-interval '15 minutes';
  return query
    with eligible as (
      select p.plan_ref,r.user_id,p.starts_at,p.ends_at,h.hours as lead_hours,
        private.clean_email(a.email) as email,p.title,
        coalesce(nullif(trim(l.address),''),nullif(trim(p.area),'')) as address,
        nullif(trim(l.meeting_point),'') as meeting_point,
        case when private.valid_maps_url(l.maps_url) then l.maps_url end as maps_url,
        coalesce(up.phone !~ '^\+91[6-9][0-9]{9}$',true) as phone_missing
      from public.custom_plans p
      join public.plan_requests r on r.plan_ref=p.plan_ref and r.status='approved'
      join public.users u on u.id=r.user_id and not u.is_banned
      join auth.users a on a.id=u.auth_id and a.email_confirmed_at is not null
      left join public.user_private up on up.user_id=r.user_id
      left join public.event_locations l on l.plan_id=p.id
      cross join (values (24),(2)) h(hours)
      where p.status='approved' and p.is_active and p.deleted_at is null
        and p.starts_at>now() and (p.price=0 or p.price_type='free' or r.paid_at is not null)
        and private.clean_email(a.email) is not null
        and p.starts_at - make_interval(hours=>h.hours) <= now()
        and p.starts_at - make_interval(hours=>h.hours) > now()-interval '30 minutes'
        and not exists (select 1 from private.event_reminder_emails e
          where e.plan_ref=p.plan_ref and e.user_id=r.user_id and e.starts_at=p.starts_at and (e.lead_hours=h.hours or e.state in ('sent','sending','uncertain')))
      order by p.starts_at,h.hours,r.user_id
      limit 20
    ), claimed as (
      insert into private.event_reminder_emails as e (plan_ref,user_id,starts_at,lead_hours)
      select q.plan_ref,q.user_id,q.starts_at,q.lead_hours from eligible q
      on conflict on constraint event_reminder_delivery_once do nothing
      returning e.id,e.token,e.plan_ref,e.user_id,e.starts_at,e.lead_hours
    )
    select c.id::text,c.token,c.lead_hours,q.email,q.title,q.starts_at,q.ends_at,q.address,q.meeting_point,q.maps_url,q.phone_missing
      from claimed c join eligible q on q.plan_ref=c.plan_ref and q.user_id=c.user_id and q.starts_at=c.starts_at and q.lead_hours=c.lead_hours;
end $function$
;
