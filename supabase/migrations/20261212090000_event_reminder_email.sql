-- Separate reminder ledger; existing booking email outbox and sender remain unchanged.
-- Only the authorized relay's service role can claim/finish these jobs.
begin;
create table private.event_reminder_emails (
  id bigint generated always as identity primary key,
  plan_ref text not null references public.custom_plans(plan_ref) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  starts_at timestamptz not null,
  lead_hours integer not null check (lead_hours in (24,2)),
  token uuid not null default gen_random_uuid(),
  state text not null default 'sending' check (state in ('sending','sent','failed','uncertain')),
  claimed_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint event_reminder_delivery_once unique (plan_ref,user_id,starts_at,lead_hours)
);
alter table private.event_reminder_emails enable row level security;
revoke all on private.event_reminder_emails from public, anon, authenticated;

create function public.claim_event_reminder_emails()
returns table(id text, token uuid, lead_hours int, email text, title text, starts_at timestamptz,
              ends_at timestamptz, address text, meeting_point text, maps_url text, phone_missing boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.app_settings where key='event_reminder_email_enabled' and value='true') then return; end if;
  -- A lost sender response cannot lead to a duplicate mail after a retry.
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
        -- Small catch-up window for normal polling delays, not a bulk backfill.
        and p.starts_at - make_interval(hours=>h.hours) <= now()
        and p.starts_at - make_interval(hours=>h.hours) > now()-interval '30 minutes'
        and not exists (select 1 from private.event_reminder_emails e
          where e.plan_ref=p.plan_ref and e.user_id=r.user_id and e.starts_at=p.starts_at and e.lead_hours=h.hours)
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
end $$;
revoke all on function public.claim_event_reminder_emails() from public,anon,authenticated;
grant execute on function public.claim_event_reminder_emails() to service_role;

-- Recheck immediately before sending, in case a booking was cancelled or the event moved after claim.
create function public.event_reminder_email_is_current(p_id bigint,p_token uuid,p_email text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from private.event_reminder_emails e
    join public.custom_plans p on p.plan_ref=e.plan_ref and p.starts_at=e.starts_at
    join public.plan_requests r on r.plan_ref=e.plan_ref and r.user_id=e.user_id
    join public.users u on u.id=e.user_id and not u.is_banned
    join auth.users a on a.id=u.auth_id and a.email_confirmed_at is not null
    where e.id=p_id and e.token=p_token and e.state='sending'
      and p.status='approved' and p.deleted_at is null and p.is_active and p.starts_at>now()
      and r.status='approved' and (p.price=0 or p.price_type='free' or r.paid_at is not null)
      and private.clean_email(a.email)=p_email
      and exists (select 1 from private.app_settings where key='event_reminder_email_enabled' and value='true')
  );
$$;
revoke all on function public.event_reminder_email_is_current(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.event_reminder_email_is_current(bigint,uuid,text) to service_role;

create function public.finish_event_reminder_email(p_id bigint,p_token uuid,p_outcome text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','rejected','ambiguous') then raise exception 'Unrecognized reminder outcome'; end if;
  update private.event_reminder_emails e set state=case p_outcome when 'accepted' then 'sent' when 'rejected' then 'failed' else 'uncertain' end,finished_at=now()
    where e.id=p_id and e.token=p_token and e.state='sending';
  return found;
end $$;
revoke all on function public.finish_event_reminder_email(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.finish_event_reminder_email(bigint,uuid,text) to service_role;
commit;
