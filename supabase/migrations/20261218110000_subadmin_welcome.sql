-- A welcome is created only for a new persisted assignment or invitation.
-- No changes to the authority to add/remove Sub Admins, or to existing assignments.
-- External mail is OFF until the separately tested authorized relay is activated.
create table private.subadmin_welcome_emails (
  id bigint generated always as identity primary key,
  city_slug text not null,
  user_id uuid,
  auth_id uuid,
  invite_email text,
  source_at timestamptz not null,
  kind text not null check (kind in ('assigned','invite')),
  state text not null check (state in ('pending','sending','sent','skipped','failed','uncertain','disabled')),
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  claim_token uuid,
  outcome text
);
alter table private.subadmin_welcome_emails enable row level security;
revoke all on private.subadmin_welcome_emails from public,anon,authenticated;
create index subadmin_welcome_pending on private.subadmin_welcome_emails(next_attempt_at,id) where state='pending';
create index subadmin_welcome_invite on private.subadmin_welcome_emails(invite_email,city_slug,source_at) where user_id is null;
create index subadmin_welcome_grant on private.subadmin_welcome_emails(user_id,city_slug,source_at) where user_id is not null;

create function private.subadmin_email_on() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.app_settings where key='subadmin_welcome_email_enabled' and value='true')
$$;

-- Reuse the existing personal notification bell (including realtime and opted-in device push).
-- The welcome is visible to the member before finishing admin MFA and after role removal.
create policy personal_subadmin_welcome_read on public.admin_notifications for select to authenticated
using (user_id=(select private.current_user_id()) and kind='subadmin_assigned');

-- Preserve the current personal and team notification allowlists, adding only the new kind.
create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.admin_notifications set read_at=now()
  where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
    and (kind in ('admin_security','attendance_reminder','host_seat_review','host_seat_reminder','host_assigned','host_removed',
      'seat_requested','seat_updated','seat_approved','seat_waitlisted','seat_expired',
      'seat_next','seat_declined','checked_in','host_announced','event_moved',
      'host_app_shortlisted','host_app_call_scheduled','host_app_trial','host_app_approved',
      'host_app_rejected','host_app_call_updated','saved_seat_available','event_photos_ready','subadmin_assigned') or private.is_team());
end $$;

create function private.subadmin_welcome_invited() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into private.subadmin_welcome_emails(city_slug,invite_email,source_at,kind,state,outcome)
  values(new.city_slug,private.clean_email(new.email),new.created_at,'invite',
    case when private.clean_email(new.email) is null then 'skipped'
         when private.subadmin_email_on() then 'pending' else 'disabled' end,
    case when private.clean_email(new.email) is null then 'invalid_email' end);
  return new;
end $$;
create trigger subadmin_welcome_invited after insert on public.sub_admin_invites
for each row execute function private.subadmin_welcome_invited();

create function private.subadmin_welcome_assigned() returns trigger
language plpgsql security definer set search_path='' as $$
declare member_auth uuid; em text; city_label text; existing_job bigint;
begin
  select u.auth_id,case when a.email_confirmed_at is not null and not u.is_banned
    and (a.banned_until is null or a.banned_until<=now()) then private.clean_email(a.email) end
  into member_auth,em from public.users u left join auth.users a on a.id=u.auth_id where u.id=new.user_id;
  select name into city_label from public.cities where slug=new.city_slug;
  perform private.notify(new.user_id,'subadmin_assigned','Congratulations! You’re a Minglos Sub Admin 🎉',
    'The Minglos Team has made you a Sub Admin for '||coalesce(city_label,new.city_slug)||
    '. Welcome to the team! Sign in and complete admin security to open your city dashboard.','/admin/');

  -- On first sign-in an existing invitation becomes an assignment. Move its
  -- email job to the verified identity instead of sending a second welcome.
  -- If mail is already sending/sent/uncertain, never resend it.
  if em is not null then
    select q.id into existing_job
    from private.subadmin_welcome_emails q join public.sub_admin_invites i
      on i.email=q.invite_email and i.city_slug=q.city_slug and i.created_at=q.source_at
    where i.email=em and i.city_slug=new.city_slug and q.user_id is null
      and q.state in ('pending','sending','sent','uncertain')
    order by q.id desc limit 1 for update of q;
    if found then
      update private.subadmin_welcome_emails q set user_id=new.user_id,auth_id=member_auth,
        invite_email=null,source_at=new.created_at,kind=case when q.state='pending' then 'assigned' else q.kind end
      where q.id=existing_job;
      return new;
    end if;
  end if;
  insert into private.subadmin_welcome_emails(city_slug,user_id,auth_id,source_at,kind,state,outcome)
  values(new.city_slug,new.user_id,member_auth,new.created_at,'assigned',
    case when em is null then 'skipped' when private.subadmin_email_on() then 'pending' else 'disabled' end,
    case when em is null then 'no_verified_email' end);
  return new;
end $$;
create trigger subadmin_welcome_assigned after insert on public.city_admins
for each row execute function private.subadmin_welcome_assigned();

-- Cancellation/revocation invalidates any queued attempt for the exact record.
-- A claimed send can be in flight; mark uncertain instead of retrying it.
create function private.subadmin_welcome_revoked() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='city_admins' then
    update private.subadmin_welcome_emails q set state=case when state='sending' then 'uncertain' else 'skipped' end,
      outcome='assignment_revoked',claim_token=null
    where q.user_id=old.user_id and q.city_slug=old.city_slug and q.source_at=old.created_at and state in ('pending','sending');
  else
    update private.subadmin_welcome_emails q set state=case when state='sending' then 'uncertain' else 'skipped' end,
      outcome='invite_removed',claim_token=null
    where q.user_id is null and q.invite_email=old.email and q.city_slug=old.city_slug
      and q.source_at=old.created_at and state in ('pending','sending');
  end if;
  return old;
end $$;
create trigger subadmin_welcome_assignment_revoked after delete on public.city_admins
for each row execute function private.subadmin_welcome_revoked();
create trigger subadmin_welcome_invitation_revoked after delete on public.sub_admin_invites
for each row execute function private.subadmin_welcome_revoked();

-- Resolve recipients only from a still-active assignment's verified auth identity,
-- or the still-pending address explicitly invited by the authorized team.
create function private.subadmin_welcome_destination(p_job private.subadmin_welcome_emails) returns text
language sql stable security definer set search_path='' as $$
  select case when p_job.user_id is not null then (
    select private.clean_email(a.email) from public.city_admins ca
    join public.users u on u.id=ca.user_id and not u.is_banned and u.auth_id=p_job.auth_id
    join auth.users a on a.id=u.auth_id and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<=now())
    where ca.user_id=p_job.user_id and ca.city_slug=p_job.city_slug and ca.created_at=p_job.source_at
  ) else (
    select private.clean_email(i.email) from public.sub_admin_invites i
    where i.email=p_job.invite_email and i.city_slug=p_job.city_slug and i.created_at=p_job.source_at
  ) end
$$;

create function public.claim_subadmin_welcome_emails()
returns table(id text,token uuid,recipient text,city text,kind text) language plpgsql security definer set search_path='' as $$
begin
  if not private.subadmin_email_on() then return; end if;
  update private.subadmin_welcome_emails q set state='uncertain',outcome='claim_expired',claim_token=null
    where q.state='sending' and q.claimed_at<now()-interval '10 minutes';
  update private.subadmin_welcome_emails q set state='skipped',outcome='expired'
    where q.state='pending' and q.created_at<=now()-interval '1 day';
  return query
  with ready as (
    select q.id,private.subadmin_welcome_destination(q) destination,coalesce(c.name,q.city_slug) city_name
    from private.subadmin_welcome_emails q left join public.cities c on c.slug=q.city_slug
    where q.state='pending' and q.next_attempt_at<=now() and q.created_at>now()-interval '1 day'
    order by q.next_attempt_at,q.id limit 5 for update of q skip locked
  ), claimed as (
    update private.subadmin_welcome_emails q set state=case when r.destination is null then 'skipped' else 'sending' end,
      outcome=case when r.destination is null then 'no_current_recipient' end,
      attempts=q.attempts+1,claimed_at=now(),claim_token=gen_random_uuid()
    from ready r where q.id=r.id
    returning q.id,q.claim_token,q.state,q.kind,r.destination,r.city_name
  ) select c.id::text,c.claim_token,c.destination,c.city_name,c.kind from claimed c where c.state='sending';
end $$;

create function public.subadmin_welcome_email_current(p_id bigint,p_token uuid,p_recipient text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.subadmin_welcome_emails q
    where q.id=p_id and q.claim_token=p_token and q.state='sending' and private.subadmin_email_on()
      and private.subadmin_welcome_destination(q)=p_recipient)
$$;

create function public.finish_subadmin_welcome_email(p_id bigint,p_token uuid,p_outcome text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','skipped','rejected','ambiguous','unconfigured')
    then raise exception 'Invalid welcome email outcome'; end if;
  update private.subadmin_welcome_emails q set state=case
    when p_outcome='accepted' then 'sent' when p_outcome='ambiguous' then 'uncertain'
    when p_outcome='skipped' then 'skipped'
    when p_outcome='unconfigured' and attempts<5 then 'pending' else 'failed' end,
    outcome=p_outcome,claim_token=null,next_attempt_at=now()+interval '2 minutes'
  where q.id=p_id and q.claim_token=p_token and q.state='sending';
  return found;
end $$;

revoke all on function private.subadmin_email_on(),private.subadmin_welcome_assigned(),private.subadmin_welcome_invited(),
  private.subadmin_welcome_revoked(),private.subadmin_welcome_destination(private.subadmin_welcome_emails)
  from public,anon,authenticated;
revoke all on function public.claim_subadmin_welcome_emails(),public.subadmin_welcome_email_current(bigint,uuid,text),
  public.finish_subadmin_welcome_email(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_subadmin_welcome_emails(),public.subadmin_welcome_email_current(bigint,uuid,text),
  public.finish_subadmin_welcome_email(bigint,uuid,text) to service_role;

-- No historical welcome jobs are created. Explicit activation after the relay is verified:
-- insert into private.app_settings(key,value) values('subadmin_welcome_email_enabled','true')
-- on conflict(key) do update set value=excluded.value;

-- Internal assignment routines are called only by existing SECURITY DEFINER
-- approval/login RPCs. Prevent direct SQL invocation by app roles; no supported
-- main-admin or member operation changes.
revoke execute on function private.apply_team(text,jsonb),private.claim_sub_admin_invites(uuid) from public,anon,authenticated;
