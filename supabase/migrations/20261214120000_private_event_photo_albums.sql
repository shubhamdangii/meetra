-- Private, event-scoped Drive albums. Public event/diary media is untouched.
-- Never expose a Drive URL through notifications, public tables, or WhatsApp.
begin;
set local lock_timeout = '5s';

create table private.event_photo_albums (
  event_id bigint primary key references public.custom_plans(id) on delete cascade,
  drive_url text check(drive_url is null or length(drive_url) between 30 and 600),
  revision integer not null check(revision>0),
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table private.event_photo_albums enable row level security;
revoke all on private.event_photo_albums from public,anon,authenticated;

-- Only HTTPS folder links on the real Drive domain. Canonicalise account-specific
-- paths and sharing parameters; retain a Drive resource key when present.
create function private.normalize_event_photo_folder(p_value text) returns text
language plpgsql immutable set search_path='' as $$
declare v text:=trim(p_value); m text[]; resource text[];
begin
  if v is null or length(v)>600 then return null; end if;
  m:=regexp_match(v,'^https://drive[.]google[.]com/drive/(u/[0-9]+/)?folders/([A-Za-z0-9_-]{8,180})/?([?][A-Za-z0-9_-]+=[A-Za-z0-9_-]+(&[A-Za-z0-9_-]+=[A-Za-z0-9_-]+)*)?$');
  if m is null then return null; end if;
  resource:=regexp_match(v,'[?&]resourcekey=([A-Za-z0-9_-]{1,200})(&|$)');
  return 'https://drive.google.com/drive/folders/'||m[2]||case when resource is not null then '?resourcekey='||resource[1] else '' end;
end $$;

create function private.event_photo_request_eligible(r public.plan_requests,e public.custom_plans) returns boolean
language sql stable set search_path='' as $$
  select coalesce(e.status='approved' and e.deleted_at is null and r.plan_ref=e.plan_ref
    and r.status in ('approved','attended') and r.refund_status is null
    and (e.price_type='free' or e.price=0 or r.paid_at is not null),false)
$$;

-- Main admin and city-scoped admins use the existing MFA-enforced predicate.
-- Only the assigned active primary host is a manager; co-host guest/door grants
-- deliberately do not extend to album publication.
create function private.event_photo_manager(e public.custom_plans) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(private.current_user_id() is not null and e.status='approved' and e.deleted_at is null
    and (private.is_city_admin(e.city_slug) or (e.host_id is not null and e.host_id=private.my_host_id())),false)
$$;

create function public.get_event_photo_album(p_ref text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e public.custom_plans; a private.event_photo_albums; me uuid:=private.current_user_id();
  manager boolean:=false; eligible boolean:=false; attendees integer:=0;
begin
  if me is null then raise exception 'Sign in first' using errcode='42501'; end if;
  select * into e from public.custom_plans where plan_ref=p_ref and status='approved' and deleted_at is null;
  if not found then return jsonb_build_object('can_manage',false,'eligible',false,'album',null); end if;
  manager:=private.event_photo_manager(e);
  select exists(select 1 from public.plan_requests r where r.plan_ref=e.plan_ref and r.user_id=me and private.event_photo_request_eligible(r,e)) into eligible;
  if not manager and not eligible then return jsonb_build_object('can_manage',false,'eligible',false,'album',null); end if;
  select * into a from private.event_photo_albums where event_id=e.id;
  if manager then
    select count(distinct r.user_id)::integer into attendees from public.plan_requests r join public.users u on u.id=r.user_id
      where r.plan_ref=e.plan_ref and private.event_photo_request_eligible(r,e) and u.auth_id is not null and not u.is_banned;
  end if;
  return jsonb_build_object('can_manage',manager,'eligible',eligible,'title',e.title,
    'revision',coalesce(a.revision,0),'recipient_count',case when manager then attendees else null end,
    'album',case when a.drive_url is not null then jsonb_build_object('drive_url',a.drive_url,'updated_at',a.updated_at) else null end);
end $$;

-- A compact list of album entry points for Your plans, without raw folder URLs.
create function public.my_event_photo_albums()
returns table(plan_ref text,title text,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
  select e.plan_ref,e.title,a.updated_at from private.event_photo_albums a join public.custom_plans e on e.id=a.event_id
  where a.drive_url is not null and exists(select 1 from public.plan_requests r where r.plan_ref=e.plan_ref and r.user_id=private.current_user_id() and private.event_photo_request_eligible(r,e))
  order by a.updated_at desc,e.id desc
$$;

-- Separate opt-in for the approved photo utility template. Missing means OFF.
-- Old booking message behavior is unchanged; no historical photo backfill.
alter table private.booking_whatsapp_outbox drop constraint booking_whatsapp_outbox_kind_check;
alter table private.booking_whatsapp_outbox add column album_revision integer;
alter table private.booking_whatsapp_outbox add constraint booking_whatsapp_outbox_kind_check
  check(kind in ('requested','waitlisted','payment_pending','confirmed_free','payment_confirmed','declined','cancelled','refund_processed','event_photos_ready'));
alter table private.booking_whatsapp_outbox add constraint booking_whatsapp_photo_revision_check
  check((kind='event_photos_ready' and album_revision is not null and album_revision>0 and refund_id is null) or (kind<>'event_photos_ready' and album_revision is null));
create unique index booking_whatsapp_photo_once on private.booking_whatsapp_outbox(request_id,album_revision) where kind='event_photos_ready';

create function private.event_photo_whatsapp_enabled() returns boolean
language sql stable security definer set search_path='' as $$
  select private.booking_whatsapp_enabled() and exists(select 1 from private.app_settings where key='event_photo_whatsapp_enabled' and value='true')
$$;

create function private.event_photo_whatsapp_current(p_request bigint,p_revision int) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.plan_requests r join public.custom_plans e on e.plan_ref=r.plan_ref
    join private.event_photo_albums a on a.event_id=e.id and a.revision=p_revision and a.drive_url is not null
    join public.users u on u.id=r.user_id and u.auth_id is not null and not u.is_banned
    where r.id=p_request and private.event_photo_request_eligible(r,e))
$$;

-- Publish/update/unpublish atomically with an optimistic version check. The
-- event lock serialises concurrent host/admin actions. Only differing links
-- notify existing eligible members, one notice per user. No Drive URL in notice.
create function public.publish_event_photo_album(p_ref text,p_drive_url text,p_expected_revision int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.custom_plans; a private.event_photo_albums; me uuid:=private.current_user_id();
  url text; rev int; recipients int:=0; wa_count int:=0; current_rev int;
begin
  if me is null then raise exception 'Sign in first' using errcode='42501'; end if;
  select * into e from public.custom_plans where plan_ref=p_ref and status='approved' and deleted_at is null for update;
  if not found or not private.event_photo_manager(e) then raise exception 'Assigned host or authorised admin required' using errcode='42501'; end if;
  if p_drive_url is not null then
    url:=private.normalize_event_photo_folder(p_drive_url);
    if url is null then raise exception 'Enter a valid HTTPS Google Drive folder link' using errcode='22023'; end if;
  end if;
  select * into a from private.event_photo_albums where event_id=e.id for update;
  current_rev:=coalesce(a.revision,0);
  if p_expected_revision is null or current_rev<>p_expected_revision then
    raise exception 'Album changed. Refresh and try again.' using errcode='40001';
  end if;
  if a.drive_url is not distinct from url then
    return jsonb_build_object('changed',false,'revision',current_rev,'notified',0,'whatsapp_queued',0);
  end if;
  rev:=current_rev+1;
  insert into private.event_photo_albums(event_id,drive_url,revision,updated_by)
    values(e.id,url,rev,me) on conflict(event_id) do update
      set drive_url=excluded.drive_url,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();

  -- Old photo jobs, including ones acquired before the update, cannot pass
  -- the immediate pre-send recheck. Keep existing booking jobs independent.
  update private.booking_whatsapp_outbox q set state='skipped',outcome='album_superseded'
    from public.plan_requests r where r.id=q.request_id and r.plan_ref=e.plan_ref and q.kind='event_photos_ready' and q.state='pending';
  if url is not null then
    insert into public.admin_notifications(user_id,kind,title,body,link)
      select distinct r.user_id,'event_photos_ready','📸 Event photos are ready',
        'Your photos from '||left(e.title,160)||' are available. Open your private album in Minglos.',
        '/event-photos/?id='||e.plan_ref
      from public.plan_requests r join public.users u on u.id=r.user_id
      where r.plan_ref=e.plan_ref and private.event_photo_request_eligible(r,e) and u.auth_id is not null and not u.is_banned;
    get diagnostics recipients=row_count;
    if private.event_photo_whatsapp_enabled() then
      insert into private.booking_whatsapp_outbox(request_id,subscription_id,kind,booking_status,album_revision)
        select r.id,s.subscription_id,'event_photos_ready',r.status,rev
        from public.plan_requests r join public.users u on u.id=r.user_id
        join private.booking_whatsapp_subscriptions s on s.user_id=r.user_id
        where r.plan_ref=e.plan_ref and private.event_photo_request_eligible(r,e) and u.auth_id is not null and not u.is_banned
        on conflict do nothing;
      get diagnostics wa_count=row_count;
    end if;
  end if;
  perform private.log(case when url is null then 'unpublish_event_photos' else 'publish_event_photos' end,
    'custom_plan',e.id::text,'Private event photo album updated',jsonb_build_object('revision',rev,'notified',recipients,'whatsapp_queued',wa_count));
  return jsonb_build_object('changed',true,'revision',rev,'notified',recipients,'whatsapp_queued',wa_count);
end $$;

create policy personal_event_photo_notification_read on public.admin_notifications for select to authenticated
using (user_id=(select private.current_user_id()) and kind='event_photos_ready');

create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.admin_notifications set read_at=now()
  where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
    and (kind in ('admin_security','attendance_reminder','host_seat_review','host_seat_reminder','host_assigned','host_removed',
      'seat_requested','seat_updated','seat_approved','seat_waitlisted','seat_expired',
      'seat_next','seat_declined','checked_in','host_announced','event_moved',
      'host_app_shortlisted','host_app_call_scheduled','host_app_trial','host_app_approved',
      'host_app_rejected','host_app_call_updated','saved_seat_available','event_photos_ready') or private.is_team());
end $$;

create or replace function private.enqueue_booking_whatsapp()
returns trigger language plpgsql security definer set search_path='' as $$
declare k text; sid uuid; info record;
begin
  if not private.booking_whatsapp_enabled() then return new; end if;
  if tg_op='UPDATE' then
    if new.status is not distinct from old.status and (old.paid_at is not null or new.paid_at is null) then return new; end if;
    if old.status='attended' and new.status='approved' then return new; end if;
  end if;
  select subscription_id into sid from private.booking_whatsapp_subscriptions where user_id=new.user_id;
  if sid is null then return new; end if;

  case new.status
    when 'pending' then k:='requested';
    when 'waitlisted' then k:='waitlisted';
    when 'approved' then
      select * into info from private.plan_price(new.plan_ref);
      if new.paid_at is not null and coalesce(new.paid_amount,0)>0 then k:='payment_confirmed';
      elsif info.price=0 or info.price_type='free' then k:='confirmed_free';
      else k:='payment_pending'; end if;
    when 'declined' then k:='declined';
    when 'cancelled' then k:='cancelled';
    else return new;
  end case;

  update private.booking_whatsapp_outbox set state='skipped',outcome='superseded'
    where request_id=new.id and state='pending' and refund_id is null and kind<>'event_photos_ready';
  insert into private.booking_whatsapp_outbox(request_id,subscription_id,kind,booking_status,amount)
    values(new.id,sid,k,new.status,case when k='payment_confirmed' then new.paid_amount end);
  return new;
end
$$;

create or replace function public.claim_booking_whatsapp()
returns table(id text,token uuid,kind text,phone text,title text,event_date text,reference text,amount int)
language sql security definer set search_path='' as $$
  with ready as (
    select q.id, s.phone, r.plan_ref, r.id as rid, c.starts_at,
      (s.user_id is null or u.is_banned or u.auth_id is null
       or case when q.kind='event_photos_ready' then not private.event_photo_whatsapp_enabled() or not private.event_photo_whatsapp_current(q.request_id,q.album_revision)
         when q.refund_id is not null then not exists(select 1 from public.refunds rf where rf.id=q.refund_id and rf.status='processed')
         else r.status is distinct from q.booking_status
           or (q.kind='payment_pending' and r.paid_at is not null)
           or (q.kind='payment_confirmed' and (r.paid_at is null or r.paid_amount is distinct from q.amount))
           or exists(select 1 from private.booking_whatsapp_outbox n where n.request_id=q.request_id and n.id>q.id and n.refund_id is null and n.kind<>'event_photos_ready')
       end) as stale
    from private.booking_whatsapp_outbox q
    join public.plan_requests r on r.id=q.request_id
    join public.users u on u.id=r.user_id
    left join private.booking_whatsapp_subscriptions s on s.user_id=u.id and s.subscription_id=q.subscription_id
    left join public.custom_plans c on c.plan_ref=r.plan_ref
    where private.booking_whatsapp_enabled() and q.state='pending' and q.next_attempt_at<=now() and q.created_at>now()-interval '1 day'
      and not exists(select 1 from private.booking_whatsapp_outbox a where a.request_id=q.request_id and a.state='sending')
    order by q.next_attempt_at,q.id limit 3 for update of q skip locked
  ), claimed as (
    update private.booking_whatsapp_outbox q set state=case when ready.stale then 'skipped' else 'sending' end,
      outcome=case when ready.stale then 'stale_or_no_consent' end,
      attempts=q.attempts+1,claimed_at=now(),claim_token=gen_random_uuid()
    from ready where q.id=ready.id
    returning q.id,q.claim_token,q.kind,q.state,q.amount,ready.phone,ready.plan_ref,ready.rid,ready.starts_at
  )
  select c.id::text,c.claim_token,c.kind,c.phone,private.plan_title(c.plan_ref),
    coalesce(to_char(c.starts_at at time zone 'Asia/Kolkata','DD Mon YYYY, HH12:MI AM')||' IST','See event details'),
    case when c.kind='event_photos_ready' then c.plan_ref else 'MG-'||c.rid::text end,c.amount
  from claimed c where c.state='sending'
$$;

create or replace function public.booking_whatsapp_can_send(p_id bigint,p_token uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.booking_whatsapp_enabled() and exists(
    select 1 from private.booking_whatsapp_outbox q
    join public.plan_requests r on r.id=q.request_id
    join public.users u on u.id=r.user_id and not u.is_banned and u.auth_id is not null
    join private.booking_whatsapp_subscriptions s on s.user_id=u.id and s.subscription_id=q.subscription_id
    where q.id=p_id and q.claim_token=p_token and q.state='sending'
      and (case when q.kind='event_photos_ready' then private.event_photo_whatsapp_enabled() and private.event_photo_whatsapp_current(q.request_id,q.album_revision)
        when q.refund_id is not null then exists(select 1 from public.refunds f where f.id=q.refund_id and f.status='processed')
        else r.status=q.booking_status and (q.kind<>'payment_pending' or r.paid_at is null)
          and (q.kind<>'payment_confirmed' or (r.paid_at is not null and r.paid_amount=q.amount))
          and not exists(select 1 from private.booking_whatsapp_outbox n where n.request_id=q.request_id and n.id>q.id and n.refund_id is null and n.kind<>'event_photos_ready') end)
  )
$$;

revoke all on function private.normalize_event_photo_folder(text),private.event_photo_request_eligible(public.plan_requests,public.custom_plans),
  private.event_photo_manager(public.custom_plans),private.event_photo_whatsapp_enabled(),private.event_photo_whatsapp_current(bigint,int)
  from public,anon,authenticated;
revoke all on function public.get_event_photo_album(text),public.my_event_photo_albums(),public.publish_event_photo_album(text,text,int) from public,anon;
grant execute on function public.get_event_photo_album(text),public.my_event_photo_albums(),public.publish_event_photo_album(text,text,int) to authenticated;
-- Existing booking transport service-role grants remain unchanged.
commit;
