-- STAGING ONLY. Never apply to production. Only synthetic data and staging event ref.
create table private.instant_events (plan_id bigint primary key references public.custom_plans(id) on delete cascade);
create table private.seat_proof (request_id bigint primary key references public.plan_requests(id) on delete cascade,jpeg bytea not null check(octet_length(jpeg) between 200 and 320000),created_at timestamptz not null default now(),unique_hash text generated always as (encode(sha256(jpeg),'hex')) stored unique);
alter table private.instant_events enable row level security;
alter table private.seat_proof enable row level security;
revoke all on private.instant_events,private.seat_proof from public,anon,authenticated;
alter table private.manual_booking_receipts alter column upi_reference drop not null,add column screenshot_review boolean not null default false;
alter table private.manual_seat_payment_intents add column hold_expires_at timestamptz;
-- BollyTech passes and on-site manual UPI. Provision the original payment QR privately.
alter table public.plan_requests
  add column bollytech_pass_size smallint,
  drop constraint plan_requests_party_size_check,
  add constraint plan_requests_party_size_check check (
    (bollytech_pass_size is null and party_size in (1,2)) or
    (bollytech_pass_size is not null and plan_ref='x1221-bhilwara-20261226'
      and party_size=bollytech_pass_size and party_size in (1,2,4))
  );
grant select (bollytech_pass_size), insert (bollytech_pass_size), update (bollytech_pass_size)
on public.plan_requests to authenticated;
alter table private.manual_seat_payment_intents drop constraint manual_seat_payment_intents_party_size_check,
  add constraint manual_seat_payment_intents_party_size_check check (party_size in (1,2,4));

create function private.bollytech_price(size integer) returns integer
language sql immutable set search_path='' as $$
  select case size when 1 then 100 when 2 then 100 when 4 then 100 end
$$;
revoke all on function private.bollytech_price(integer) from public,anon,authenticated;

create table private.invite_events (
  plan_id bigint primary key references public.custom_plans on delete cascade,
  emails text[] not null
);
create table private.bollytech_upi_qr (
  plan_id bigint primary key references public.custom_plans on delete cascade,
  jpeg bytea not null check (octet_length(jpeg) between 200 and 320000)
);
alter table private.invite_events enable row level security;
alter table private.bollytech_upi_qr enable row level security;
revoke all on private.invite_events, private.bollytech_upi_qr from public,anon,authenticated;

create function private.save_signup_mode(pid bigint, settings jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare mode text:=settings->>'join_mode'; emails text[];
begin
  if mode is null and settings->'instant_join'='true'::jsonb then mode:='instant'; end if;
  if mode is null then return; end if;
  if mode not in ('review','instant','invite') then raise exception 'Choose a valid booking mode'; end if;
  if mode='invite' then
    if jsonb_typeof(settings->'invite_emails') is distinct from 'array' then raise exception 'Add at least one invited email'; end if;
    select array_agg(distinct lower(trim(address)) order by lower(trim(address))) into emails
      from jsonb_array_elements_text(settings->'invite_emails') q(address);
    if coalesce(cardinality(emails),0) not between 1 and 250 or exists(
      select 1 from unnest(emails) email where email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(email)>254
    ) then raise exception 'Add 1 to 250 valid invited emails'; end if;
    insert into private.invite_events values(pid,emails) on conflict(plan_id) do update set emails=excluded.emails;
  else
    delete from private.invite_events where plan_id=pid;
  end if;
  if mode='instant' then
    insert into private.instant_events values(pid) on conflict do nothing;
  else
    delete from private.instant_events where plan_id=pid;
  end if;
end $$;
revoke all on function private.save_signup_mode(bigint,jsonb) from public,anon,authenticated;

create function public.event_signup_settings(p_id bigint) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('join_mode',case when i.plan_id is not null then 'invite'
    when a.plan_id is not null then 'instant' else 'review' end,'invite_emails',coalesce(i.emails,'{}'), 'qr_ready',p.plan_ref='x1221-bhilwara-20261226'
      and private.is_admin() and exists(select 1 from private.bollytech_upi_qr q where q.plan_id=p.id))
  from public.custom_plans p
  left join private.instant_events a on a.plan_id=p.id
  left join private.invite_events i on i.plan_id=p.id
  where p.id=p_id and p.deleted_at is null and
    (private.is_admin() or (p.host_id is not null and p.host_id=private.my_host_id()))
$$;
revoke all on function public.event_signup_settings(bigint) from public,anon;
grant execute on function public.event_signup_settings(bigint) to authenticated;

create function public.event_signup_mode(p_ref text) returns text
language sql stable security definer set search_path='' as $$
  select case when i.plan_id is not null then 'invite' when a.plan_id is not null then 'instant' else 'review' end
  from public.custom_plans p left join private.instant_events a on a.plan_id=p.id
  left join private.invite_events i on i.plan_id=p.id
  where p.plan_ref=p_ref and p.status='approved' and p.is_active and p.deleted_at is null
$$;
revoke all on function public.event_signup_mode(text) from public;
grant execute on function public.event_signup_mode(text) to anon,authenticated;

create function private.guard_event_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare email_list text[];
begin
  if tg_op='UPDATE' and old.status<>'cancelled' then
    if old.plan_ref='x1221-bhilwara-20261226' and old.paid_at is null and new.status='cancelled'
      and old.user_id=private.current_user_id() and exists(
        select 1 from private.manual_seat_payment_intents where request_id=old.id and reported_at is not null
      ) then raise exception 'Your payment is under review. Contact Minglos before cancelling'; end if;
    if new.bollytech_pass_size is distinct from old.bollytech_pass_size
      or (old.bollytech_pass_size is not null and new.party_size is distinct from old.party_size) then
      raise exception 'The selected pass cannot change on an active booking';
    end if;
    return new;
  end if;
  if new.status not in ('pending','waitlisted') then return new; end if;
  if tg_op='UPDATE' and old.status=new.status then return new; end if;
  if new.plan_ref='x1221-bhilwara-20261226' and new.bollytech_pass_size is null then
    raise exception 'Choose one of the three BollyTech passes on the event page';
  end if;
  select i.emails into email_list from private.invite_events i join public.custom_plans p on p.id=i.plan_id
  where p.plan_ref=new.plan_ref;
  if found and not exists(
    select 1 from public.users u join auth.users a on a.id=u.auth_id
    where u.id=new.user_id and a.email_confirmed_at is not null and lower(a.email)=any(email_list)
  ) then raise exception 'This event is invite only. Sign in with your invited email.' using errcode='42501'; end if;
  return new;
end $$;
revoke all on function private.guard_event_signup() from public,anon,authenticated;
create trigger aa_guard_event_signup before insert or update of status,party_size,bollytech_pass_size on public.plan_requests
for each row execute function private.guard_event_signup();

create function public.admin_set_bollytech_upi_qr(p_image text) returns void
language plpgsql security definer set search_path='' as $$
declare photo bytea; pid bigint;
begin
  if not coalesce(private.is_admin(),false) then raise exception 'Main admins only' using errcode='42501'; end if;
  if p_image is null or length(p_image)>426668 then raise exception 'Upload a valid QR image'; end if;
  photo:=decode(p_image,'base64');
  if substring(photo from 1 for 3)<>decode('ffd8ff','hex') or substring(photo from octet_length(photo)-1)<>decode('ffd9','hex') then
    raise exception 'JPEG required';
  end if;
  perform private.lock_event_seats('x1221-bhilwara-20261226',true);
  select id into pid from public.custom_plans where plan_ref='x1221-bhilwara-20261226';
  if not found then raise exception 'BollyTech event unavailable'; end if;
  if exists(select 1 from private.bollytech_upi_qr where plan_id=pid) and exists(
    select 1 from private.manual_seat_payment_intents i join public.plan_requests r on r.id=i.request_id
    where r.plan_ref='x1221-bhilwara-20261226' and i.sent_at is not null
  ) then raise exception 'QR was already shown to guests. Resolve outstanding payments before changing it'; end if;
  insert into private.bollytech_upi_qr values(pid,photo) on conflict(plan_id) do update set jpeg=excluded.jpeg;
end $$;
revoke all on function public.admin_set_bollytech_upi_qr(text) from public,anon;
grant execute on function public.admin_set_bollytech_upi_qr(text) to authenticated;

insert into private.instant_events select id from public.custom_plans
where plan_ref='x1221-bhilwara-20261226' on conflict do nothing;

CREATE OR REPLACE FUNCTION public.admin_save_event_draft(p_id bigint, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare settings jsonb := p_payload; r public.custom_plans; n public.custom_plans; nid bigint;
begin
  p_payload := p_payload - 'instant_join';

  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  if p_id is null then
    n := private.event_merge(r, p_payload);
    insert into public.custom_plans (city_slug, title, category, category_other, event_type, image_url, host_id, starts_at, ends_at, booking_closes_at, area, price, price_type,
                                     seats, emoji, blurb, steps, tags, status, created_by, starts_on, time_label)
    values (n.city_slug, n.title, n.category, n.category_other, n.event_type, n.image_url, n.host_id, n.starts_at, n.ends_at, n.booking_closes_at, n.area, coalesce(n.price, 0),
            coalesce(n.price_type, 'reservation'), coalesce(n.seats, 12), coalesce(n.emoji, '✨'), coalesce(n.blurb, ''),
            coalesce(n.steps, '{}'), coalesce(n.tags, '{}'), 'draft', private.current_user_id(), current_date, 'tbd')
    returning id into nid;
    perform private.save_signup_mode(nid, settings);
    perform private.save_event_location(nid, p_payload);
    return nid;
  end if;
  select * into r from public.custom_plans where id = p_id for update;
  if not found or r.deleted_at is not null then raise exception 'Event not found'; end if;
  if r.status <> 'draft' then raise exception 'Only drafts can be edited directly. For a live event, use "Request change".'; end if;
  n := private.event_merge(r, p_payload);
  update public.custom_plans set title = n.title, category = n.category, category_other = n.category_other, event_type = n.event_type, image_url = n.image_url,
    city_slug = n.city_slug, host_id = n.host_id,
    starts_at = n.starts_at, ends_at = n.ends_at, booking_closes_at = n.booking_closes_at, area = n.area, price = n.price,
    price_type = n.price_type, seats = n.seats, emoji = n.emoji, blurb = n.blurb, steps = n.steps, tags = n.tags
  where id = p_id;
  perform private.save_event_location(p_id, p_payload);
  perform private.save_signup_mode(p_id, settings);
  return p_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.host_save_event_draft(p_id bigint, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare settings jsonb := p_payload; me bigint := private.my_host_id(); h public.host_profiles; r public.custom_plans; n public.custom_plans; nid bigint;
  j jsonb := coalesce(p_payload, '{}'::jsonb) - 'host_id' - 'city_slug';
begin
  p_payload := p_payload - 'instant_join';
  j := j - 'instant_join';
  if me is null then raise exception 'Only approved hosts can do this' using errcode = 'insufficient_privilege'; end if;
  select * into h from public.host_profiles where id = me;
  if p_id is null then
    n := private.event_merge(r, j);
    insert into public.custom_plans (city_slug, title, category, category_other, event_type, image_url, host_id, starts_at, ends_at, booking_closes_at, area, price, price_type,
                                     seats, emoji, blurb, steps, tags, status, created_by, starts_on, time_label)
    values (h.city_slug, n.title, n.category, n.category_other, n.event_type, n.image_url, me, n.starts_at, n.ends_at, n.booking_closes_at, n.area, coalesce(n.price, 0),
            coalesce(n.price_type, 'reservation'), coalesce(n.seats, 12), coalesce(n.emoji, '✨'), coalesce(n.blurb, ''),
            coalesce(n.steps, '{}'), coalesce(n.tags, '{}'), 'draft', private.current_user_id(), current_date, 'tbd')
    returning id into nid;
    perform private.save_signup_mode(nid, settings);
    perform private.save_event_location(nid, j);
    return nid;
  end if;
  select * into r from public.custom_plans where id = p_id for update;
  if not found or r.deleted_at is not null or r.host_id is distinct from me then raise exception 'Event not found'; end if;
  if r.status <> 'draft' then raise exception 'Only drafts can be edited. Ask the team to change a live event.'; end if;
  n := private.event_merge(r, j);
  update public.custom_plans set title = n.title, category = n.category, category_other = n.category_other, event_type = n.event_type, image_url = n.image_url,
    starts_at = n.starts_at, ends_at = n.ends_at,
    booking_closes_at = n.booking_closes_at, area = n.area, price = n.price, price_type = n.price_type, seats = n.seats,
    emoji = n.emoji, blurb = n.blurb, steps = n.steps, tags = n.tags
  where id = p_id;
  perform private.save_event_location(p_id, j);
  perform private.save_signup_mode(p_id, settings);
  return p_id;
end $function$
;
create or replace function private.validate_event_booking_details()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  answer text;
  remaining integer;
begin
  -- Existing requests can still be approved, cancelled, paid or checked in.
  if new.status not in ('pending', 'waitlisted') or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'cancelled'
    and new.party_size is not distinct from old.party_size
    and new.icebreaker is not distinct from old.icebreaker
    and new.companion_name is not distinct from old.companion_name
    and new.companion_phone is not distinct from old.companion_phone then
    return new;
  end if;

  if new.bollytech_pass_size is not null then
    if new.companion_name is not null or new.companion_phone is not null then
      raise exception 'Table passes are booked under the lead guest';
    end if;
    return new;
  end if;

  answer := substr(new.icebreaker, strpos(new.icebreaker, E'\nA: ') + 4);
  if new.icebreaker is null or left(new.icebreaker, 3) <> 'Q: '
    or strpos(new.icebreaker, E'\nA: ') <= 3
    or answer !~ '[^[:space:]]' then
    raise exception 'Answer the event question before requesting a seat. Refresh the event page if needed.'
      using errcode = 'check_violation';
  end if;

  if new.party_size = 2 then
    if new.companion_name is null or new.companion_name !~ '[^[:space:]]'
      or char_length(new.companion_name) > 120
      or new.companion_phone is null or new.companion_phone !~ '^\+[1-9][0-9]{7,14}$' then
      raise exception 'Enter your friend’s full name and a valid mobile number. Refresh the event page if needed.'
        using errcode = 'check_violation';
    end if;
    select seats - private.confirmed_event_seats(new.plan_ref) into remaining
    from public.custom_plans where plan_ref = new.plan_ref;
    if remaining = 1 then
      raise exception 'Only one seat remains. Request a seat for yourself.'
        using errcode = 'check_violation';
    end if;
  elsif new.companion_name is not null or new.companion_phone is not null then
    raise exception 'Companion details require a two-person request.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

create or replace function private.instant_seat() returns trigger language plpgsql security definer set search_path='' as $$
declare prev text:=current_setting('meetra.queue',true); c public.custom_plans;
begin
 if new.status <> 'pending' or (tg_op='UPDATE' and old.status not in ('cancelled','waitlisted')) then return new; end if;
 select p.* into c from public.custom_plans p where p.plan_ref=new.plan_ref
   and (exists(select 1 from private.instant_events i where i.plan_id=p.id)
     or exists(select 1 from private.invite_events i where i.plan_id=p.id));
 if not found or not coalesce(private.event_ready(c),false) or new.auto_closed_at is not null or now()>=least(c.starts_at,c.booking_closes_at) then return new; end if;
 perform private.lock_event_seats(new.plan_ref,true);
 if private.confirmed_event_seats(new.plan_ref)+new.party_size>c.seats or exists(select 1 from public.plan_requests where plan_ref=new.plan_ref and status='waitlisted' and auto_closed_at is null and (created_at,id)<(new.created_at,new.id)) then return new; end if;
 perform set_config('meetra.queue','1',true);
 update public.plan_requests set status='approved' where id=new.id and status='pending' and paid_at is null;
 perform set_config('meetra.queue',coalesce(prev,''),true);
 return new;
end $$;
create or replace function private.prepare_manual_seat_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; total bigint;
begin
 if new.status<>'approved' or new.paid_at is not null or new.auto_closed_at is not null then return new; end if;
 select * into e from public.custom_plans where plan_ref=new.plan_ref;
 if not found or e.price_type='free' or e.price<=0 or not coalesce(private.event_ready(e),false)
    or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then return new; end if;
 if exists(select 1 from public.payments p where (p.request_id=new.id or (p.user_id=new.user_id and p.plan_ref=new.plan_ref))
    and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then return new; end if;
 total:=coalesce(private.bollytech_price(new.bollytech_pass_size),e.price::bigint*100*new.party_size);
 if total<=0 or total>2147483647 then return new; end if;
 insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
 values(new.id,total::integer,new.party_size,new.decided_at) on conflict(request_id) do nothing;
 return new;
end $$;
CREATE OR REPLACE FUNCTION public.manual_seat_payment(p_id bigint, p_action text DEFAULT 'read'::text, p_reference text DEFAULT NULL::text, p_paise integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 who uuid:=private.current_user_id(); r public.plan_requests%rowtype; e public.custom_plans%rowtype;
 intent private.manual_seat_payment_intents%rowtype; receipt private.manual_booking_receipts%rowtype;
 is_staff boolean; staff_action boolean; available boolean; conflict boolean; refund_due boolean; total bigint;
 ref text:=upper(trim(p_reference)); recipient uuid; verified_email text; warn text; state text; onsite boolean; review_open boolean;
begin
 if who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','read_admin','prepare','sent','report','confirm','review_image','unmatched','refund','open_qr') then
   raise exception 'Invalid payment action' using errcode='22023'; end if;
 select * into r from public.plan_requests where id=p_id;
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 is_staff:=coalesce(private.can_manage_plan(r.plan_ref),false);
 staff_action:=p_action in ('read_admin','prepare','sent','confirm','review_image','unmatched','refund');
 if (staff_action and not is_staff) or (not staff_action and r.user_id is distinct from who) then
   raise exception 'Booking unavailable' using errcode='42501'; end if;
 if p_action not in ('read','read_admin') then
   perform private.lock_event_seats(r.plan_ref,true);
   select * into r from public.plan_requests where id=p_id for update;
   if not found or (staff_action and not coalesce(private.can_manage_plan(r.plan_ref),false)) or
     (not staff_action and r.user_id is distinct from who) then raise exception 'Booking unavailable' using errcode='42501'; end if;
 end if;
 select * into e from public.custom_plans where plan_ref=r.plan_ref for share;
 if not found then raise exception 'Event unavailable'; end if;
 onsite:=e.plan_ref='x1221-bhilwara-20261226';
 select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 select * into receipt from private.manual_booking_receipts where request_id=r.id;
 conflict:=exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
   and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded'));
 total:=coalesce(receipt.amount,intent.amount,private.bollytech_price(r.bollytech_pass_size),e.price::bigint*100*r.party_size);
 refund_due:=receipt.request_id is not null and r.refund_status in ('pending','failed') and (r.status in ('cancelled','declined') or e.status='cancelled');
 available:=coalesce(r.status='approved' and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null
   and e.price>0 and e.price_type<>'free' and private.event_ready(e)
   and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
   and not conflict and total between 1 and 2147483647
   and (intent.request_id is null or (intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at)),false);
 review_open:=coalesce(onsite and staff_action and intent.reported_at is not null and r.status='approved'
   and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null and not conflict
   and intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at
   and private.event_ready(e) and now()<e.ends_at,false);
 warn:=case when conflict and r.paid_at is null then 'An earlier online payment needs reconciliation. Do not pay again; contact Minglos.'
   when not (available or review_open) and r.paid_at is null then 'Payment is not available. If you already paid, contact Minglos; do not pay again.'
   when r.paid_at is not null and (r.status not in ('approved','attended') or r.refund_status is not null) then 'Booking is closed. Review payment or refund status with Minglos.'
   else null end;
 if staff_action then
   select a.email into verified_email from public.users u join auth.users a on a.id=u.auth_id
   where u.id=r.user_id and a.email_confirmed_at is not null and a.email is not null
     and a.email not like '%@whatsapp.meetra.invalid' and a.email not like '%@example.invalid';
 end if;
 if p_action not in ('read','read_admin') then
   if p_action='refund' then
     if not coalesce(refund_due,false) or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from receipt.amount then
       raise exception 'This manual refund is not eligible or the returned amount/reference does not match';
     end if;
     insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by)
     values(r.id,receipt.amount,ref,auth.uid());
     update public.plan_requests set refund_status='refunded' where id=r.id;
     perform private.log('manual_refund_recorded','seat_request',r.id::text,'Actual manual refund verified',jsonb_build_object('plan_ref',r.plan_ref,'amount',receipt.amount));
     perform private.notify(r.user_id,'payment_review','Refund recorded','Minglos recorded the returned payment for booking #'||r.id||'. Check your bank account.','/saved/');
     return jsonb_build_object('state','refunded','paise',receipt.amount,'available',false);
   end if;
   if p_action='confirm' and r.status in ('approved','attended') and r.refund_status is null and receipt.request_id is not null and receipt.upi_reference=ref and receipt.amount=p_paise then
     return jsonb_build_object('state','confirmed','paise',receipt.amount,'available',false);
   end if;
   if not (available or (review_open and p_action in ('confirm','unmatched'))) then raise exception '%',coalesce(warn,'Payment is unavailable'); end if;
   if p_action='open_qr' then
     if not onsite or intent.request_id is null or intent.reported_at is not null
       or not exists(select 1 from private.bollytech_upi_qr where plan_id=e.id) then
       raise exception 'Payment QR is unavailable for this booking';
     end if;
     update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()) where request_id=r.id;
     return (select jsonb_build_object('image', replace(encode(jpeg,'base64'),chr(10),''), 'paise',intent.amount)
       from private.bollytech_upi_qr where plan_id=e.id);
   elsif p_action='prepare' then
     insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
     values(r.id,total::integer,r.party_size,r.decided_at) on conflict(request_id) do nothing;
   else
     if intent.request_id is null then raise exception 'Wait for Minglos to prepare payment instructions'; end if;
     if p_action='sent' then
       update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()),sent_by=coalesce(sent_by,who) where request_id=r.id;
     elsif p_action='report' then
       if (onsite or exists(select 1 from private.instant_events where plan_id=e.id)) and not exists(select 1 from private.seat_proof where request_id=r.id) then raise exception 'Attach your screenshot first'; end if;
       if intent.reported_at is null then
         select user_id into recipient from public.host_profiles where id=e.host_id and status='active' and deleted_at is null;
         if recipient is not null then perform private.notify(recipient,'host_seat_review','Payment reported','Booking #'||r.id||' is awaiting admin review.','/host/'); end if;
         update private.manual_seat_payment_intents set reported_at=now() where request_id=r.id;
         for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=e.city_slug loop
           perform private.notify(recipient,'team_seat_review','Guest reported a payment','Check bank credit for booking #'||r.id||'. A report is not proof of payment.','/admin/');
         end loop;
       end if;
     elsif p_action='unmatched' then
       update private.manual_seat_payment_intents set unmatched_at=now() where request_id=r.id;
       perform private.notify(r.user_id,'payment_review','Payment not yet matched','Minglos could not match your payment yet. Do not pay twice; reply to the team with your receipt if available.','/saved/');
     elsif p_action='review_image' then
       if onsite or r.user_id=who or p_paise is distinct from intent.amount or intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id and unique_hash=p_reference) then raise exception 'Review the current screenshot for another guest before approving'; end if;
       insert into private.manual_booking_receipts(request_id,amount,recorded_by,screenshot_review) values(r.id,intent.amount,auth.uid(),true);
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('screenshot_accepted','seat_request',r.id::text,'Pass released by screenshot review only',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false,'image_review',true);
     elsif p_action='confirm' then
       if r.user_id=who then raise exception 'A different authorized admin must verify your own payment' using errcode='42501'; end if;
       if ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
         raise exception 'Enter the actual bank transaction reference and exact received amount';
       end if;
       if onsite and (intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id)) then
         raise exception 'Wait for the guest to submit their payment screenshot';
       end if;
       -- A reference can settle only one booking. No external payment API or fake gateway IDs.
       insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
       values(r.id,intent.amount,ref,auth.uid());
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('manual_payment_confirmed','seat_request',r.id::text,'Bank credit verified and booking confirmed',
         jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount,'method','merchant_upi'));
       if onsite then
         perform private.notify(r.user_id,'payment_review','BollyTech payment verified','Your entry QR is ready in Your Plans.','/ticket/?id='||r.plan_ref);
       end if;
       return jsonb_build_object('onsite',onsite,'state','confirmed','paise',intent.amount,'available',false);
     end if;
   end if;
   select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 end if;
 state:=case when r.refund_status='refunded' then 'refunded'
    when coalesce(refund_due,false) then 'refund_due'
    when r.paid_at is not null and r.status in ('approved','attended') and r.refund_status is null then 'confirmed'
    when r.paid_at is not null then 'closed'
    when intent.unmatched_at is not null then 'unmatched'
    when intent.reported_at is not null then 'reported'
    when intent.sent_at is not null then 'instructions_shared'
    when intent.request_id is not null then 'ready'
    else 'awaiting_instructions' end;
 return jsonb_build_object('onsite',onsite,'qr_ready',onsite and exists(select 1 from private.bollytech_upi_qr where plan_id=e.id),'instant',exists(select 1 from private.instant_events where plan_id=e.id),'image_review',receipt.screenshot_review,'state',state,'paise',total,'available',available or review_open,
   'deadline',least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'warning',warn,'refund_due',coalesce(refund_due,false),'prepared',intent.request_id is not null,'sent_at',intent.sent_at,
   'reported_at',intent.reported_at,'email',case when staff_action then verified_email else null end);
exception when unique_violation then
 raise exception 'This payment reference is already recorded. Reconcile the transaction before continuing.';
end $function$
;
create or replace function public.submit_seat_proof(p_id bigint,p_image text) returns jsonb language plpgsql security definer set search_path='' as $$
declare photo bytea; pid bigint; ref text;
begin
 select r.plan_ref,c.id into ref,pid from public.plan_requests r join public.custom_plans c on c.plan_ref=r.plan_ref join private.instant_events i on i.plan_id=c.id where r.id=p_id and r.user_id=private.current_user_id() and r.status='approved' and r.paid_at is null;
 if not found or p_image is null or length(p_image)>426668 then raise exception 'Booking or image unavailable'; end if;
 perform private.lock_event_seats(ref,true);
 if ref='x1221-bhilwara-20261226' and not exists(
   select 1 from private.manual_seat_payment_intents
   where request_id=p_id and sent_at is not null and reported_at is null
 ) then raise exception 'Open Pay Here before submitting your screenshot'; end if;
 photo:=decode(p_image,'base64');
 if substring(photo from 1 for 3)<>decode('ffd8ff','hex') or substring(photo from octet_length(photo)-1)<>decode('ffd9','hex') then raise exception 'JPEG required'; end if;
 insert into private.seat_proof(request_id,jpeg) values(p_id,photo) on conflict(request_id) do nothing;
 return public.manual_seat_payment(p_id,'report');
end $$;

-- An AFTER trigger approves the stored row before the older notification triggers
-- process the original pending or waitlisted record. Keep only the current status.
do $migration$
declare target text; definition text; after_begin text;
begin
  foreach target in array array['private.notify_member_request()', 'private.notify_seat_review_team()',
    'private.enqueue_booking_email()', 'private.enqueue_booking_whatsapp()'] loop
    if to_regprocedure(target) is null then continue; end if;
    definition:=pg_get_functiondef(to_regprocedure(target));
    after_begin:=regexp_replace(definition, E'\n(begin|BEGIN)\n',
      E'\n\\1\n  if new.status in (''pending'',''waitlisted'') and exists (select 1 from public.plan_requests where id=new.id and status=''approved'') then return new; end if;\n');
    if after_begin=definition then raise exception 'Could not update booking status notification: %',target; end if;
    execute after_begin;
  end loop;
end $migration$;

revoke all on function private.instant_seat() from public,anon,authenticated;
create trigger ab_instant_join after insert or update of status on public.plan_requests for each row execute function private.instant_seat();
revoke all on function public.submit_seat_proof(bigint,text) from public,anon;
grant execute on function public.submit_seat_proof(bigint,text) to authenticated;
-- BollyTech-only cancellations, independent rejoin attempts, and manual refund review.
-- Do not initiate or claim a bank transfer. The admin records actual incoming and outgoing references.

set local lock_timeout='5s';

-- Preserve uniqueness for every other plan. BollyTech may retain two cancelled attempts
-- plus the current attempt, with at most one non-cancelled booking.
alter table public.plan_requests drop constraint plan_requests_one_per_user;
create unique index plan_requests_other_event_once on public.plan_requests(plan_ref,user_id)
 where plan_ref<>'x1221-bhilwara-20261226';
create unique index plan_requests_bollytech_one_open on public.plan_requests(plan_ref,user_id)
 where plan_ref='x1221-bhilwara-20261226' and status<>'cancelled';

create table private.bollytech_cancellation_reviews (
 request_id bigint primary key references public.plan_requests(id),
 cancelled_at timestamptz not null default now(),
 no_payment_at timestamptz,
 reviewed_by uuid
);
alter table private.bollytech_cancellation_reviews enable row level security;
revoke all on private.bollytech_cancellation_reviews from public,anon,authenticated;

create or replace function private.guard_event_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare email_list text[];
begin
  if new.plan_ref='x1221-bhilwara-20261226' then
    -- Each attempt has its own booking ID, receipt, door token and refund record.
    if tg_op='INSERT' then
      perform private.lock_event_seats(new.plan_ref,false);
      if (select count(*) from public.plan_requests r where r.plan_ref=new.plan_ref and r.user_id=new.user_id)>=3 then
        raise exception 'You have used both rejoin attempts for this event';
      end if;
      if exists(select 1 from public.payments p where p.user_id=new.user_id and p.plan_ref=new.plan_ref) then
        raise exception 'An earlier online payment needs reconciliation before rejoining';
      end if;
    elsif old.status='cancelled' and (new.status<>'cancelled' or new.party_size is distinct from old.party_size or new.bollytech_pass_size is distinct from old.bollytech_pass_size) then
      raise exception 'Start a new booking for this event. The cancelled booking is kept for refund history.';
    end if;
  end if;
  if tg_op='UPDATE' and old.status<>'cancelled' then
    if new.bollytech_pass_size is distinct from old.bollytech_pass_size
      or (old.bollytech_pass_size is not null and new.party_size is distinct from old.party_size) then
      raise exception 'The selected pass cannot change on an active booking';
    end if;
    return new;
  end if;
  if new.status not in ('pending','waitlisted') then return new; end if;
  if tg_op='UPDATE' and old.status=new.status then return new; end if;
  if new.plan_ref='x1221-bhilwara-20261226' and new.bollytech_pass_size is null then
    raise exception 'Choose one of the three BollyTech passes on the event page';
  end if;
  select i.emails into email_list from private.invite_events i join public.custom_plans p on p.id=i.plan_id
  where p.plan_ref=new.plan_ref;
  if found and not exists(
    select 1 from public.users u join auth.users a on a.id=u.auth_id
    where u.id=new.user_id and a.email_confirmed_at is not null and lower(a.email)=any(email_list)
  ) then raise exception 'This event is invite only. Sign in with your invited email.' using errcode='42501'; end if;
  return new;
end $$;

create function private.bollytech_flag_refund() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.plan_ref='x1221-bhilwara-20261226' and new.status='cancelled' and old.status<>'cancelled'
   and new.paid_at is not null and new.refund_status is null
   and exists(select 1 from private.manual_booking_receipts where request_id=new.id) then
   new.refund_status:='pending';
 end if;
 return new;
end $$;
revoke all on function private.bollytech_flag_refund() from public,anon,authenticated;
create trigger bollytech_flag_refund before update of status on public.plan_requests
for each row execute function private.bollytech_flag_refund();

create function private.bollytech_cancelled_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; city text;
begin
 if new.plan_ref<>'x1221-bhilwara-20261226' or new.status<>'cancelled' or old.status='cancelled' then return new; end if;
 if new.refund_status='pending' or exists(select 1 from private.manual_seat_payment_intents
    where request_id=new.id and (sent_at is not null or reported_at is not null)) then
   insert into private.bollytech_cancellation_reviews(request_id) values(new.id) on conflict do nothing;
   select city_slug into city from public.custom_plans where plan_ref=new.plan_ref;
   for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=city loop
     perform private.notify(recipient,'team_seat_review','BollyTech cancellation: payment review','Check booking #'||new.id||' and resolve any eligible refund within 24 hours of cancellation.','/admin/');
   end loop;
 end if;
 return new;
end $$;
revoke all on function private.bollytech_cancelled_review() from public,anon,authenticated;
create trigger bollytech_cancelled_review after update of status on public.plan_requests
for each row execute function private.bollytech_cancelled_review();

CREATE OR REPLACE FUNCTION public.manual_seat_payment(p_id bigint, p_action text DEFAULT 'read'::text, p_reference text DEFAULT NULL::text, p_paise integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 who uuid:=private.current_user_id(); r public.plan_requests%rowtype; e public.custom_plans%rowtype;
 intent private.manual_seat_payment_intents%rowtype; receipt private.manual_booking_receipts%rowtype;
 is_staff boolean; staff_action boolean; available boolean; conflict boolean; refund_due boolean; total bigint;
 ref text:=upper(trim(p_reference)); recipient uuid; verified_email text; warn text; state text; onsite boolean; review_open boolean; cancellation private.bollytech_cancellation_reviews%rowtype;
begin
 if who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','read_admin','prepare','sent','report','confirm','review_image','unmatched','refund','open_qr','confirm_cancelled','close_unpaid') then
   raise exception 'Invalid payment action' using errcode='22023'; end if;
 select * into r from public.plan_requests where id=p_id;
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 is_staff:=coalesce(private.can_manage_plan(r.plan_ref),false);
 staff_action:=p_action in ('read_admin','prepare','sent','confirm','review_image','unmatched','refund','confirm_cancelled','close_unpaid');
 if (staff_action and not is_staff) or (not staff_action and r.user_id is distinct from who) then
   raise exception 'Booking unavailable' using errcode='42501'; end if;
 if p_action not in ('read','read_admin') then
   perform private.lock_event_seats(r.plan_ref,true);
   select * into r from public.plan_requests where id=p_id for update;
   if not found or (staff_action and not coalesce(private.can_manage_plan(r.plan_ref),false)) or
     (not staff_action and r.user_id is distinct from who) then raise exception 'Booking unavailable' using errcode='42501'; end if;
 end if;
 select * into e from public.custom_plans where plan_ref=r.plan_ref for share;
 if not found then raise exception 'Event unavailable'; end if;
 onsite:=e.plan_ref='x1221-bhilwara-20261226';
 select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 select * into receipt from private.manual_booking_receipts where request_id=r.id;
 if onsite then select * into cancellation from private.bollytech_cancellation_reviews where request_id=r.id; end if;
 conflict:=exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
   and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded'));
 total:=coalesce(receipt.amount,intent.amount,private.bollytech_price(r.bollytech_pass_size),e.price::bigint*100*r.party_size);
 refund_due:=receipt.request_id is not null and r.refund_status in ('pending','failed') and (r.status in ('cancelled','declined') or e.status='cancelled');
 available:=coalesce(r.status='approved' and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null
   and e.price>0 and e.price_type<>'free' and private.event_ready(e)
   and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
   and not conflict and total between 1 and 2147483647
   and (intent.request_id is null or (intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at)),false);
 review_open:=coalesce(onsite and staff_action and intent.reported_at is not null and r.status='approved'
   and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null and not conflict
   and intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at
   and private.event_ready(e) and now()<e.ends_at,false);
 warn:=case when conflict and r.paid_at is null then 'An earlier online payment needs reconciliation. Do not pay again; contact Minglos.'
   when not (available or review_open) and r.paid_at is null then 'Payment is not available. If you already paid, contact Minglos; do not pay again.'
   when r.paid_at is not null and (r.status not in ('approved','attended') or r.refund_status is not null) then 'Booking is closed. Review payment or refund status with Minglos.'
   else null end;
 if staff_action then
   select a.email into verified_email from public.users u join auth.users a on a.id=u.auth_id
   where u.id=r.user_id and a.email_confirmed_at is not null and a.email is not null
     and a.email not like '%@whatsapp.meetra.invalid' and a.email not like '%@example.invalid';
 end if;
 if p_action not in ('read','read_admin') then
   if p_action in ('confirm_cancelled','close_unpaid') then
     if not onsite or not is_staff or r.user_id=who or r.status<>'cancelled' or cancellation.request_id is null
       or cancellation.no_payment_at is not null or receipt.request_id is not null or r.paid_at is not null or conflict then
       raise exception 'This cancellation is not eligible for payment reconciliation';
     end if;
     if p_action='close_unpaid' then
       update private.bollytech_cancellation_reviews set no_payment_at=now(),reviewed_by=auth.uid() where request_id=r.id;
       perform private.log('cancelled_payment_not_found','seat_request',r.id::text,'No bank credit matched',jsonb_build_object('plan_ref',r.plan_ref));
       perform private.notify(r.user_id,'payment_review','Cancellation payment review complete','No payment was matched for booking #'||r.id||'. Contact support if a debit appears in your account.','/saved/');
       return jsonb_build_object('onsite',true,'state','no_payment','paise',total,'available',false);
     end if;
     if intent.request_id is null or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
       raise exception 'Enter the actual received bank reference and exact amount for this cancelled booking';
     end if;
     insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
     values(r.id,intent.amount,ref,auth.uid());
     -- The booking remains cancelled. No entry pass can be issued for it.
     update public.plan_requests set paid_at=now(),paid_amount=intent.amount,refund_status='pending' where id=r.id;
     update private.bollytech_cancellation_reviews set reviewed_by=auth.uid() where request_id=r.id;
     perform private.log('cancelled_payment_verified','seat_request',r.id::text,'Bank credit matched, refund pending',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
     perform private.notify(r.user_id,'payment_review','Refund pending','Payment verified for cancelled booking #'||r.id||'. Minglos will arrange your eligible refund.','/saved/');
     return jsonb_build_object('onsite',true,'state','refund_due','paise',intent.amount,'available',false,'refund_due',true,
       'refund_deadline',cancellation.cancelled_at+interval '24 hours');
   end if;
   if p_action='refund' then
     if not coalesce(refund_due,false) or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from receipt.amount then
       raise exception 'This manual refund is not eligible or the returned amount/reference does not match';
     end if;
     insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by)
     values(r.id,receipt.amount,ref,auth.uid());
     update public.plan_requests set refund_status='refunded' where id=r.id;
     perform private.log('manual_refund_recorded','seat_request',r.id::text,'Actual manual refund verified',jsonb_build_object('plan_ref',r.plan_ref,'amount',receipt.amount));
     perform private.notify(r.user_id,'payment_review','Refund recorded','Minglos recorded the returned payment for booking #'||r.id||'. Check your bank account.','/saved/');
     return jsonb_build_object('onsite',onsite,'state','refunded','paise',receipt.amount,'available',false);
   end if;
   if p_action='confirm' and r.status in ('approved','attended') and r.refund_status is null and receipt.request_id is not null and receipt.upi_reference=ref and receipt.amount=p_paise then
     return jsonb_build_object('state','confirmed','paise',receipt.amount,'available',false);
   end if;
   if not (available or (review_open and p_action in ('confirm','unmatched'))) then raise exception '%',coalesce(warn,'Payment is unavailable'); end if;
   if p_action='open_qr' then
     if not onsite or intent.request_id is null or intent.reported_at is not null
       or not exists(select 1 from private.bollytech_upi_qr where plan_id=e.id) then
       raise exception 'Payment QR is unavailable for this booking';
     end if;
     update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()) where request_id=r.id;
     return (select jsonb_build_object('image', replace(encode(jpeg,'base64'),chr(10),''), 'paise',intent.amount)
       from private.bollytech_upi_qr where plan_id=e.id);
   elsif p_action='prepare' then
     insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
     values(r.id,total::integer,r.party_size,r.decided_at) on conflict(request_id) do nothing;
   else
     if intent.request_id is null then raise exception 'Wait for Minglos to prepare payment instructions'; end if;
     if p_action='sent' then
       update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()),sent_by=coalesce(sent_by,who) where request_id=r.id;
     elsif p_action='report' then
       if (onsite or exists(select 1 from private.instant_events where plan_id=e.id)) and not exists(select 1 from private.seat_proof where request_id=r.id) then raise exception 'Attach your screenshot first'; end if;
       if intent.reported_at is null then
         select user_id into recipient from public.host_profiles where id=e.host_id and status='active' and deleted_at is null;
         if recipient is not null then perform private.notify(recipient,'host_seat_review','Payment reported','Booking #'||r.id||' is awaiting admin review.','/host/'); end if;
         update private.manual_seat_payment_intents set reported_at=now() where request_id=r.id;
         for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=e.city_slug loop
           perform private.notify(recipient,'team_seat_review','Guest reported a payment','Check bank credit for booking #'||r.id||'. A report is not proof of payment.','/admin/');
         end loop;
       end if;
     elsif p_action='unmatched' then
       update private.manual_seat_payment_intents set unmatched_at=now() where request_id=r.id;
       perform private.notify(r.user_id,'payment_review','Payment not yet matched','Minglos could not match your payment yet. Do not pay twice; reply to the team with your receipt if available.','/saved/');
     elsif p_action='review_image' then
       if onsite or r.user_id=who or p_paise is distinct from intent.amount or intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id and unique_hash=p_reference) then raise exception 'Review the current screenshot for another guest before approving'; end if;
       insert into private.manual_booking_receipts(request_id,amount,recorded_by,screenshot_review) values(r.id,intent.amount,auth.uid(),true);
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('screenshot_accepted','seat_request',r.id::text,'Pass released by screenshot review only',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false,'image_review',true);
     elsif p_action='confirm' then
       if r.user_id=who then raise exception 'A different authorized admin must verify your own payment' using errcode='42501'; end if;
       if ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
         raise exception 'Enter the actual bank transaction reference and exact received amount';
       end if;
       if onsite and (intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id)) then
         raise exception 'Wait for the guest to submit their payment screenshot';
       end if;
       -- A reference can settle only one booking. No external payment API or fake gateway IDs.
       insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
       values(r.id,intent.amount,ref,auth.uid());
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('manual_payment_confirmed','seat_request',r.id::text,'Bank credit verified and booking confirmed',
         jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount,'method','merchant_upi'));
       if onsite then
         perform private.notify(r.user_id,'payment_review','BollyTech payment verified','Your entry QR is ready in Your Plans.','/ticket/?id='||r.plan_ref);
       end if;
       return jsonb_build_object('onsite',onsite,'state','confirmed','paise',intent.amount,'available',false);
     end if;
   end if;
   select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 end if;
 state:=case when r.refund_status='refunded' then 'refunded'
    when coalesce(refund_due,false) then 'refund_due'
    when onsite and r.status='cancelled' and cancellation.no_payment_at is not null then 'no_payment'
    when onsite and r.status='cancelled' and cancellation.request_id is not null and r.paid_at is null then 'refund_review'
    when onsite and r.status='cancelled' and r.paid_at is null then 'no_payment'
    when r.paid_at is not null and r.status in ('approved','attended') and r.refund_status is null then 'confirmed'
    when r.paid_at is not null then 'closed'
    when intent.unmatched_at is not null then 'unmatched'
    when intent.reported_at is not null then 'reported'
    when intent.sent_at is not null then 'instructions_shared'
    when intent.request_id is not null then 'ready'
    else 'awaiting_instructions' end;
 return jsonb_build_object('onsite',onsite,'qr_ready',onsite and exists(select 1 from private.bollytech_upi_qr where plan_id=e.id),'instant',exists(select 1 from private.instant_events where plan_id=e.id),'image_review',receipt.screenshot_review,'state',state,'paise',total,'available',available or review_open,
   'deadline',least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'warning',case when onsite and r.status='cancelled' then null else warn end,
   'refund_deadline',case when cancellation.request_id is not null then cancellation.cancelled_at+interval '24 hours' end,
   'refund_due',coalesce(refund_due,false),'prepared',intent.request_id is not null,'sent_at',intent.sent_at,
   'reported_at',intent.reported_at,'email',case when staff_action then verified_email else null end);
exception when unique_violation then
 raise exception 'This payment reference is already recorded. Reconcile the transaction before continuing.';
end $function$
;

-- The same permission check as the existing reviewer. Keep cancelled proof accessible for refunds.
create or replace function public.review_seat_proof(p_id bigint) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('photo',replace(encode(p.jpeg,'base64'),chr(10),''),'token',p.unique_hash,'submitted',p.created_at)
 from private.seat_proof p join public.plan_requests r on r.id=p.request_id
 where r.id=p_id and private.can_manage_plan(r.plan_ref) and r.user_id<>private.current_user_id()
 and r.paid_at is null and (r.status='approved' or (r.plan_ref='x1221-bhilwara-20261226' and r.status='cancelled'
   and exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null)))
$$;

-- Add an explicit admin queue without altering existing status filters.
do $queue$
declare f text; before_f text;
begin
 f:=pg_get_functiondef('public.admin_seat_requests_page(date,date,text,text[],text,text,integer,text,text[],integer,integer)'::regprocedure);
 before_f:=f;
 f:=replace(f,'as manual_reported_at',
  'as manual_reported_at, exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null and (r.paid_at is null or r.refund_status in (''pending'',''failed''))) as bollytech_refund_review');
 if f=before_f then raise exception 'Admin payment projection changed'; end if;
 before_f:=f;
 f:=replace(f,'when ''payment_due'' then coalesce(needs_manual_payment,false)', 'when ''bollytech_refunds'' then bollytech_refund_review
 when ''payment_due'' then coalesce(needs_manual_payment,false)');
 if f=before_f then raise exception 'Admin payment filter changed'; end if;
 before_f:=f;
 f:=replace(f,'jsonb_build_object(''payment_due'',(select count(*) from matching where not expired and needs_manual_payment))',
  'jsonb_build_object(''payment_due'',(select count(*) from matching where not expired and needs_manual_payment),''bollytech_refunds'',(select count(*) from matching where bollytech_refund_review))');
 if f=before_f then raise exception 'Admin payment counts changed'; end if;
 execute f;
end $queue$;


-- Production booking guard; event dates and member city come from stored records.

set local lock_timeout = '5s';
create or replace function private.cross_city_booking_allowed(member_city text, event_city text, event_start timestamptz, checked_at timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(nullif(member_city,'') is not null and nullif(event_city,'') is not null
    and (member_city = event_city or event_start >= checked_at + interval '168 hours'), false)
$$;
revoke all on function private.cross_city_booking_allowed(text,text,timestamptz,timestamptz) from public, anon, authenticated;

create or replace function private.guard_cross_city_booking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member_city text; event_city text; event_start timestamptz;
begin
  -- Existing seat requests, approvals, payment, cancellation and history remain intact.
  if new.status not in ('pending','waitlisted','approved') then return new; end if;
  if tg_op = 'UPDATE' then
    if new.user_id is not distinct from old.user_id and new.plan_ref is not distinct from old.plan_ref
      and old.status not in ('cancelled','declined')
      and new.party_size <= old.party_size then return new; end if;
  end if;
  select u.city_slug into member_city from public.users u where u.id=new.user_id;
  select p.city_slug,p.starts_at into event_city,event_start from public.custom_plans p where p.plan_ref=new.plan_ref;
  if nullif(member_city,'') is null then
    raise exception 'Set your profile city before requesting a seat.' using errcode='23514';
  end if;
  if nullif(event_city,'') is null or event_start is null then
    raise exception 'This event could not be verified for registration.' using errcode='23514';
  end if;
  if not private.cross_city_booking_allowed(member_city,event_city,event_start,clock_timestamp()) then
    raise exception 'You can only register for events in another city at least 7 days before they start.' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function private.guard_cross_city_booking() from public, anon, authenticated;
create trigger a0_cross_city_booking_guard before insert or update of status, user_id, plan_ref, party_size
on public.plan_requests for each row execute function private.guard_cross_city_booking();

-- Fail the migration if any boundary is incorrect. No real booking is created.
do $$
declare t timestamptz := '2026-12-24 12:00:00+05:30';
begin
  if not private.cross_city_booking_allowed('bhilwara','bhilwara',t+interval '1 day',t)
    or private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '167 hours 59 minutes 59 seconds',t)
    or not private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '168 hours',t)
    or not private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '169 hours',t)
    or private.cross_city_booking_allowed(null,'ahmedabad',t+interval '8 days',t)
    or private.cross_city_booking_allowed('bhilwara','ahmedabad',null,t)
    then raise exception 'Cross-city registration rule failed its boundary tests'; end if;
end $$;

-- REVIEW DRAFT ONLY. Not applied. Verify against staging and production before migration.
-- Existing paid bookings are not changed. Complimentary admission never sets paid_at or paid_amount.

set local lock_timeout='5s';

alter table public.plan_requests add column is_complimentary boolean not null default false;
alter table public.plan_requests add constraint plan_requests_complimentary_solo_check
 check (not is_complimentary or (plan_ref='x1221-bhilwara-20261226' and party_size=1 and bollytech_pass_size=1 and paid_at is null and paid_amount is null and refund_status is null));
create unique index plan_requests_one_complimentary_per_member on public.plan_requests(plan_ref,user_id) where is_complimentary;
grant select (is_complimentary) on public.plan_requests to authenticated;
revoke insert (is_complimentary),update (is_complimentary) on public.plan_requests from public,anon,authenticated;

create table private.bollytech_complimentary_campaign (
 plan_ref text primary key check (plan_ref='x1221-bhilwara-20261226'),
 token uuid not null unique default gen_random_uuid(),
 claim_limit integer not null default 50 check (claim_limit between 1 and 50),
 enabled boolean not null default false
);
alter table private.bollytech_complimentary_campaign enable row level security;
revoke all on private.bollytech_complimentary_campaign from public,anon,authenticated;
insert into private.bollytech_complimentary_campaign(plan_ref) values ('x1221-bhilwara-20261226');

-- The marker cannot be changed on existing bookings, even by an admin's ordinary editor.
create function private.guard_complimentary_marker() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.is_complimentary is distinct from new.is_complimentary then raise exception 'Complimentary admission cannot be changed on an existing booking'; end if;
 if old.is_complimentary and (old.user_id is distinct from new.user_id or old.plan_ref is distinct from new.plan_ref) then raise exception 'Complimentary admission cannot be transferred'; end if;
 return new;
end $$;
revoke all on function private.guard_complimentary_marker() from public,anon,authenticated;
create trigger guard_complimentary_marker before update on public.plan_requests for each row execute function private.guard_complimentary_marker();

-- Expose only valid/available status, never the campaign token.
create function public.bollytech_invitation_status(p_token uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce((
  select jsonb_build_object('valid',c.enabled and e.status='approved' and e.is_active and e.deleted_at is null and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'remaining',case when exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.status='waitlisted' and r.auto_closed_at is null) then 0 else greatest(0,least(c.claim_limit-(select count(*)::int from public.plan_requests r where r.plan_ref=c.plan_ref and r.is_complimentary),e.seats-private.confirmed_event_seats(c.plan_ref))) end)
  from private.bollytech_complimentary_campaign c join public.custom_plans e on e.plan_ref=c.plan_ref where c.token=p_token
 ),jsonb_build_object('valid',false,'remaining',0))
$$;
revoke all on function public.bollytech_invitation_status(uuid) from public,anon,authenticated;
grant execute on function public.bollytech_invitation_status(uuid) to anon,authenticated;

-- Uses the same seat lock, eligibility, contact, cutoff and instant-join triggers as paid bookings.
create function public.claim_bollytech_invitation(p_token uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare who uuid:=private.current_user_id(); c private.bollytech_complimentary_campaign; e public.custom_plans; existing public.plan_requests; new_id bigint;
begin
 if auth.uid() is null or who is null or not exists(select 1 from auth.users a where a.id=auth.uid() and a.email_confirmed_at is not null) then raise exception 'Sign in with a verified account first' using errcode='42501'; end if;
 select * into c from private.bollytech_complimentary_campaign where token=p_token;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 perform private.lock_event_seats(c.plan_ref,true);
 select * into c from private.bollytech_complimentary_campaign where token=p_token for update;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 select * into existing from public.plan_requests where plan_ref=c.plan_ref and user_id=who and is_complimentary;
 if found then
   if existing.status in ('approved','attended') then return existing.id; end if;
   raise exception 'This complimentary invitation was already used';
 end if;
 select * into e from public.custom_plans where plan_ref=c.plan_ref for share;
 if not found or not c.enabled or not coalesce(private.event_ready(e),false) or e.status<>'approved' or not e.is_active or e.deleted_at is not null or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then raise exception 'This invitation is closed'; end if;
 if (select count(*) from public.plan_requests r where r.plan_ref=c.plan_ref and r.is_complimentary)>=c.claim_limit then raise exception 'Complimentary invitations are full'; end if;
 if private.confirmed_event_seats(c.plan_ref)>=e.seats or exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.status='waitlisted' and r.auto_closed_at is null) then raise exception 'No invitation seat is currently available'; end if;
 if exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.user_id=who and r.status not in ('cancelled','declined')) then raise exception 'You already have a booking; manage it from Your Plans'; end if;
 insert into public.plan_requests(plan_ref,user_id,party_size,bollytech_pass_size,is_complimentary,status)
 values(c.plan_ref,who,1,1,true,'pending') returning id into new_id;
 if not exists(select 1 from public.plan_requests where id=new_id and status='approved') then raise exception 'Your invitation could not be confirmed. Please try again later'; end if;
 return new_id;
end $$;
revoke all on function public.claim_bollytech_invitation(uuid) from public,anon,authenticated;
grant execute on function public.claim_bollytech_invitation(uuid) to authenticated;

-- Main/city admin access is additionally constrained to the event they can manage.
create function public.admin_bollytech_invitation(p_enabled boolean default null,p_limit integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ref constant text:='x1221-bhilwara-20261226'; c private.bollytech_complimentary_campaign; used integer; checked integer; total integer;
begin
 if auth.uid() is null or not coalesce(private.is_admin(),false) or not coalesce(private.can_manage_plan(ref),false) then raise exception 'Event admin only' using errcode='42501'; end if;
 perform private.lock_event_seats(ref,true);
 select * into c from private.bollytech_complimentary_campaign where plan_ref=ref for update;
 select count(*)::int,count(*) filter(where status='attended')::int into used,checked from public.plan_requests where plan_ref=ref and is_complimentary;
 select seats into total from public.custom_plans where plan_ref=ref;
 if p_limit is not null and (p_limit<greatest(1,used) or p_limit>least(total,50)) then raise exception 'Limit must cover existing claims and not exceed event capacity'; end if;
 if p_enabled is not null or p_limit is not null then
   update private.bollytech_complimentary_campaign set enabled=coalesce(p_enabled,enabled),claim_limit=coalesce(p_limit,claim_limit) where plan_ref=ref returning * into c;
 end if;
 return jsonb_build_object('token',c.token,'enabled',c.enabled,'limit',c.claim_limit,'claimed',used,'checked_in',checked,'remaining',greatest(0,least(c.claim_limit-used,total-private.confirmed_event_seats(ref))));
end $$;
revoke all on function public.admin_bollytech_invitation(boolean,integer) from public,anon,authenticated;
grant execute on function public.admin_bollytech_invitation(boolean,integer) to authenticated;

-- Existing admission, communications and payment rules accept the explicit entitlement.
CREATE OR REPLACE FUNCTION private.door_eligible(r plan_requests)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.status in ('approved','attended')
    and r.refund_status is distinct from 'refunded'
    and exists (
      select 1 from public.custom_plans c
      where c.plan_ref = r.plan_ref
        and c.deleted_at is null
        and c.status = 'approved'
        and (c.price_type = 'free' or c.price = 0 or r.paid_at is not null or r.is_complimentary)
    )
$function$
;
CREATE OR REPLACE FUNCTION private.attendee_confirmed(r plan_requests, c custom_plans)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select coalesce(r.plan_ref=c.plan_ref and r.status in ('approved','attended') and r.refund_status is null and (c.price_type='free' or c.price=0 or r.paid_at is not null or r.is_complimentary),false) $function$
;
CREATE OR REPLACE FUNCTION private.event_photo_request_eligible(r plan_requests, e custom_plans)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(e.status='approved' and e.deleted_at is null and r.plan_ref=e.plan_ref
    and r.status in ('approved','attended') and r.refund_status is null
    and (e.price_type='free' or e.price=0 or r.paid_at is not null or r.is_complimentary),false)
$function$
;
CREATE OR REPLACE FUNCTION private.prepare_manual_seat_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.custom_plans%rowtype; total bigint;
begin
 if new.is_complimentary or new.status<>'approved' or new.paid_at is not null or new.auto_closed_at is not null then return new; end if;
 select * into e from public.custom_plans where plan_ref=new.plan_ref;
 if not found or e.price_type='free' or e.price<=0 or not coalesce(private.event_ready(e),false)
    or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then return new; end if;
 if exists(select 1 from public.payments p where (p.request_id=new.id or (p.user_id=new.user_id and p.plan_ref=new.plan_ref))
    and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then return new; end if;
 total:=coalesce(private.bollytech_price(new.bollytech_pass_size),e.price::bigint*100*new.party_size);
 if total<=0 or total>2147483647 then return new; end if;
 insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
 values(new.id,total::integer,new.party_size,new.decided_at) on conflict(request_id) do nothing;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.enqueue_booking_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare kind text; price_info record;
begin
 -- Instant acceptance runs before this trigger. Don't email both receipt and approval.
 if new.status in ('pending','waitlisted') and exists(select 1 from public.plan_requests where id=new.id and status='approved') then return new; end if;
 if tg_op='UPDATE' then
   if new.status is not distinct from old.status and (old.paid_at is not null or new.paid_at is null) then return new; end if;
   if old.status='attended' and new.status='approved' then return new; end if;
 end if;
 case new.status
 when 'pending' then kind:='requested';
 when 'waitlisted' then kind:='waitlisted';
 when 'approved' then
   select * into price_info from private.plan_price(new.plan_ref);
   if not new.is_complimentary and new.paid_at is null and coalesce(price_info.price,1)>0 and coalesce(price_info.price_type,'reservation')<>'free' then kind:='payment_pending';
   else kind:='confirmed'; end if;
 when 'declined' then kind:='declined';
 when 'cancelled' then kind:='cancelled';
 else return new;
 end case;
 if kind in ('cancelled','declined') and exists(select 1 from public.custom_plans e where e.plan_ref=new.plan_ref and (e.status='cancelled' or e.deleted_at is not null)) then kind:='event_cancelled'; end if;
 -- Never send a second cancellation when a cancelled booking's incoming credit is later verified.
 if tg_op='UPDATE' and new.status in ('cancelled','declined') and new.status=old.status then return new; end if;
 perform private.queue_essential_booking_email(new.id,kind);
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.notify_member_seat()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text := private.plan_title(new.plan_ref); link text := '/saved/'; pr record;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into pr from private.plan_price(new.plan_ref);
  if new.status = 'approved' and old.status <> 'attended' then
    if not new.is_complimentary and new.paid_at is null and coalesce(pr.price, 1) > 0 and coalesce(pr.price_type, 'reservation') <> 'free' then
      perform private.notify(new.user_id, 'seat_approved', '🎉 A seat is yours! Pay to confirm',
        'You got a seat at ' || t || '. Pay in Your plans to lock it in.', link);
    else
      perform private.notify(new.user_id, 'seat_approved', '🎉 Congrats! Your seat is confirmed',
        'You''re in for ' || t || '. Your door pass is ready in Your plans.', '/ticket/?id=' || new.plan_ref);
    end if;
  elsif new.status = 'waitlisted' then
    perform private.notify(new.user_id, 'seat_waitlisted', '🕒 You''re on the waiting list',
      t || ' is full right now. We''ll tell you the moment a seat opens.', link);
  elsif new.status = 'declined' and new.auto_closed_at is not null then
    perform private.notify(new.user_id, 'seat_expired', '😔 Sorry, better luck next time',
      'Seats for ' || t || ' filled up before we could confirm you. Try another plan, new ones are added every week.'
      || case when new.paid_at is not null then ' Your payment is being refunded.' else '' end, '/events/');
  elsif new.status = 'pending' and old.status = 'waitlisted' then
    perform private.notify(new.user_id, 'seat_next', '🎟 You''re next in line',
      'A seat may open at ' || t || '. Check Your Plans to confirm interest before any invitation expires. The team must still approve your request.', link);
  elsif new.status = 'declined' then
    perform private.notify(new.user_id, 'seat_declined', 'Not this time',
      'We couldn''t fit you into ' || t || case when new.paid_at is not null then '. Your payment is being refunded.' else '.' end, '/events/');
  elsif new.status = 'attended' then
    perform private.notify(new.user_id, 'checked_in', '✅ You''re checked in', 'Welcome to ' || t || '! Have the best time.', link);
  end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.enqueue_booking_whatsapp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k text; sid uuid; info record;
begin
  if new.status in ('pending','waitlisted') and exists (select 1 from public.plan_requests where id=new.id and status='approved') then return new; end if;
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
      elsif new.is_complimentary or info.price=0 or info.price_type='free' then k:='confirmed_free';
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
$function$
;
CREATE OR REPLACE FUNCTION public.manual_seat_payment(p_id bigint, p_action text DEFAULT 'read'::text, p_reference text DEFAULT NULL::text, p_paise integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 who uuid:=private.current_user_id(); r public.plan_requests%rowtype; e public.custom_plans%rowtype;
 intent private.manual_seat_payment_intents%rowtype; receipt private.manual_booking_receipts%rowtype;
 is_staff boolean; staff_action boolean; available boolean; conflict boolean; refund_due boolean; total bigint;
 ref text:=upper(trim(p_reference)); recipient uuid; verified_email text; warn text; state text; onsite boolean; review_open boolean; cancellation private.bollytech_cancellation_reviews%rowtype;
begin
 if who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','read_admin','prepare','sent','report','confirm','review_image','unmatched','refund','open_qr','confirm_cancelled','close_unpaid') then
   raise exception 'Invalid payment action' using errcode='22023'; end if;
 select * into r from public.plan_requests where id=p_id;
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 is_staff:=coalesce(private.can_manage_plan(r.plan_ref),false);
 staff_action:=p_action in ('read_admin','prepare','sent','confirm','review_image','unmatched','refund','confirm_cancelled','close_unpaid');
 if (staff_action and not is_staff) or (not staff_action and r.user_id is distinct from who) then
   raise exception 'Booking unavailable' using errcode='42501'; end if;
 if p_action not in ('read','read_admin') then
   perform private.lock_event_seats(r.plan_ref,true);
   select * into r from public.plan_requests where id=p_id for update;
   if not found or (staff_action and not coalesce(private.can_manage_plan(r.plan_ref),false)) or
     (not staff_action and r.user_id is distinct from who) then raise exception 'Booking unavailable' using errcode='42501'; end if;
 end if;
 if r.is_complimentary then raise exception 'Complimentary admission has no payment or refund'; end if;
 select * into e from public.custom_plans where plan_ref=r.plan_ref for share;
 if not found then raise exception 'Event unavailable'; end if;
 onsite:=e.plan_ref='x1221-bhilwara-20261226';
 select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 select * into receipt from private.manual_booking_receipts where request_id=r.id;
 if onsite then select * into cancellation from private.bollytech_cancellation_reviews where request_id=r.id; end if;
 conflict:=exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
   and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded'));
 total:=coalesce(receipt.amount,intent.amount,private.bollytech_price(r.bollytech_pass_size),e.price::bigint*100*r.party_size);
 refund_due:=receipt.request_id is not null and r.refund_status in ('pending','failed') and (r.status in ('cancelled','declined') or e.status='cancelled');
 available:=coalesce(r.status='approved' and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null
   and e.price>0 and e.price_type<>'free' and private.event_ready(e)
   and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
   and not conflict and total between 1 and 2147483647
   and (intent.request_id is null or (intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at)),false);
 review_open:=coalesce(onsite and staff_action and intent.reported_at is not null and r.status='approved'
   and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null and not conflict
   and intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at
   and private.event_ready(e) and now()<e.ends_at,false);
 warn:=case when conflict and r.paid_at is null then 'An earlier online payment needs reconciliation. Do not pay again; contact Minglos.'
   when not (available or review_open) and r.paid_at is null then 'Payment is not available. If you already paid, contact Minglos; do not pay again.'
   when r.paid_at is not null and (r.status not in ('approved','attended') or r.refund_status is not null) then 'Booking is closed. Review payment or refund status with Minglos.'
   else null end;
 if staff_action then
   select a.email into verified_email from public.users u join auth.users a on a.id=u.auth_id
   where u.id=r.user_id and a.email_confirmed_at is not null and a.email is not null
     and a.email not like '%@whatsapp.meetra.invalid' and a.email not like '%@example.invalid';
 end if;
 if p_action not in ('read','read_admin') then
   if p_action in ('confirm_cancelled','close_unpaid') then
     if not onsite or not is_staff or r.user_id=who or r.status<>'cancelled' or cancellation.request_id is null
       or cancellation.no_payment_at is not null or receipt.request_id is not null or r.paid_at is not null or conflict then
       raise exception 'This cancellation is not eligible for payment reconciliation';
     end if;
     if p_action='close_unpaid' then
       update private.bollytech_cancellation_reviews set no_payment_at=now(),reviewed_by=auth.uid() where request_id=r.id;
       perform private.log('cancelled_payment_not_found','seat_request',r.id::text,'No bank credit matched',jsonb_build_object('plan_ref',r.plan_ref));
       perform private.notify(r.user_id,'payment_review','Cancellation payment review complete','No payment was matched for booking #'||r.id||'. Contact support if a debit appears in your account.','/saved/');
       return jsonb_build_object('onsite',true,'state','no_payment','paise',total,'available',false);
     end if;
     if intent.request_id is null or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
       raise exception 'Enter the actual received bank reference and exact amount for this cancelled booking';
     end if;
     insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
     values(r.id,intent.amount,ref,auth.uid());
     -- The booking remains cancelled. No entry pass can be issued for it.
     update public.plan_requests set paid_at=now(),paid_amount=intent.amount,refund_status='pending' where id=r.id;
     update private.bollytech_cancellation_reviews set reviewed_by=auth.uid() where request_id=r.id;
     perform private.log('cancelled_payment_verified','seat_request',r.id::text,'Bank credit matched, refund pending',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
     perform private.notify(r.user_id,'payment_review','Refund pending','Payment verified for cancelled booking #'||r.id||'. Minglos will arrange your eligible refund.','/saved/');
     return jsonb_build_object('onsite',true,'state','refund_due','paise',intent.amount,'available',false,'refund_due',true,
       'refund_deadline',cancellation.cancelled_at+interval '24 hours');
   end if;
   if p_action='refund' then
     if not coalesce(refund_due,false) or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from receipt.amount then
       raise exception 'This manual refund is not eligible or the returned amount/reference does not match';
     end if;
     insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by)
     values(r.id,receipt.amount,ref,auth.uid());
     update public.plan_requests set refund_status='refunded' where id=r.id;
     perform private.log('manual_refund_recorded','seat_request',r.id::text,'Actual manual refund verified',jsonb_build_object('plan_ref',r.plan_ref,'amount',receipt.amount));
     perform private.notify(r.user_id,'payment_review','Refund recorded','Minglos recorded the returned payment for booking #'||r.id||'. Check your bank account.','/saved/');
     return jsonb_build_object('onsite',onsite,'state','refunded','paise',receipt.amount,'available',false);
   end if;
   if p_action='confirm' and r.status in ('approved','attended') and r.refund_status is null and receipt.request_id is not null and receipt.upi_reference=ref and receipt.amount=p_paise then
     return jsonb_build_object('state','confirmed','paise',receipt.amount,'available',false);
   end if;
   if not (available or (review_open and p_action in ('confirm','unmatched'))) then raise exception '%',coalesce(warn,'Payment is unavailable'); end if;
   if p_action='open_qr' then
     if not onsite or intent.request_id is null or intent.reported_at is not null
       or not exists(select 1 from private.bollytech_upi_qr where plan_id=e.id) then
       raise exception 'Payment QR is unavailable for this booking';
     end if;
     update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()) where request_id=r.id;
     return (select jsonb_build_object('image', replace(encode(jpeg,'base64'),chr(10),''), 'paise',intent.amount)
       from private.bollytech_upi_qr where plan_id=e.id);
   elsif p_action='prepare' then
     insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
     values(r.id,total::integer,r.party_size,r.decided_at) on conflict(request_id) do nothing;
   else
     if intent.request_id is null then raise exception 'Wait for Minglos to prepare payment instructions'; end if;
     if p_action='sent' then
       update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()),sent_by=coalesce(sent_by,who) where request_id=r.id;
     elsif p_action='report' then
       if (onsite or exists(select 1 from private.instant_events where plan_id=e.id)) and not exists(select 1 from private.seat_proof where request_id=r.id) then raise exception 'Attach your screenshot first'; end if;
       if intent.reported_at is null then
         select user_id into recipient from public.host_profiles where id=e.host_id and status='active' and deleted_at is null;
         if recipient is not null then perform private.notify(recipient,'host_seat_review','Payment reported','Booking #'||r.id||' is awaiting admin review.','/host/'); end if;
         update private.manual_seat_payment_intents set reported_at=now() where request_id=r.id;
         for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=e.city_slug loop
           perform private.notify(recipient,'team_seat_review','Guest reported a payment','Check bank credit for booking #'||r.id||'. A report is not proof of payment.','/admin/');
         end loop;
       end if;
     elsif p_action='unmatched' then
       update private.manual_seat_payment_intents set unmatched_at=now() where request_id=r.id;
       perform private.notify(r.user_id,'payment_review','Payment not yet matched','Minglos could not match your payment yet. Do not pay twice; reply to the team with your receipt if available.','/saved/');
     elsif p_action='review_image' then
       if onsite or r.user_id=who or p_paise is distinct from intent.amount or intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id and unique_hash=p_reference) then raise exception 'Review the current screenshot for another guest before approving'; end if;
       insert into private.manual_booking_receipts(request_id,amount,recorded_by,screenshot_review) values(r.id,intent.amount,auth.uid(),true);
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('screenshot_accepted','seat_request',r.id::text,'Pass released by screenshot review only',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false,'image_review',true);
     elsif p_action='confirm' then
       if r.user_id=who then raise exception 'A different authorized admin must verify your own payment' using errcode='42501'; end if;
       if ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
         raise exception 'Enter the actual bank transaction reference and exact received amount';
       end if;
       if onsite and (intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id)) then
         raise exception 'Wait for the guest to submit their payment screenshot';
       end if;
       -- A reference can settle only one booking. No external payment API or fake gateway IDs.
       insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
       values(r.id,intent.amount,ref,auth.uid());
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('manual_payment_confirmed','seat_request',r.id::text,'Bank credit verified and booking confirmed',
         jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount,'method','merchant_upi'));
       if onsite then
         perform private.notify(r.user_id,'payment_review','BollyTech payment verified','Your entry QR is ready in Your Plans.','/ticket/?id='||r.plan_ref);
       end if;
       return jsonb_build_object('onsite',onsite,'state','confirmed','paise',intent.amount,'available',false);
     end if;
   end if;
   select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 end if;
 state:=case when r.refund_status='refunded' then 'refunded'
    when coalesce(refund_due,false) then 'refund_due'
    when onsite and r.status='cancelled' and cancellation.no_payment_at is not null then 'no_payment'
    when onsite and r.status='cancelled' and cancellation.request_id is not null and r.paid_at is null then 'refund_review'
    when onsite and r.status='cancelled' and r.paid_at is null then 'no_payment'
    when r.paid_at is not null and r.status in ('approved','attended') and r.refund_status is null then 'confirmed'
    when r.paid_at is not null then 'closed'
    when intent.unmatched_at is not null then 'unmatched'
    when intent.reported_at is not null then 'reported'
    when intent.sent_at is not null then 'instructions_shared'
    when intent.request_id is not null then 'ready'
    else 'awaiting_instructions' end;
 return jsonb_build_object('onsite',onsite,'qr_ready',onsite and exists(select 1 from private.bollytech_upi_qr where plan_id=e.id),'instant',exists(select 1 from private.instant_events where plan_id=e.id),'image_review',receipt.screenshot_review,'state',state,'paise',total,'available',available or review_open,
   'deadline',least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'warning',case when onsite and r.status='cancelled' then null else warn end,
   'refund_deadline',case when cancellation.request_id is not null then cancellation.cancelled_at+interval '24 hours' end,
   'refund_due',coalesce(refund_due,false),'prepared',intent.request_id is not null,'sent_at',intent.sent_at,
   'reported_at',intent.reported_at,'email',case when staff_action then verified_email else null end);
exception when unique_violation then
 raise exception 'This payment reference is already recorded. Reconcile the transaction before continuing.';
end $function$
;
CREATE OR REPLACE FUNCTION public.submit_seat_proof(p_id bigint, p_image text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare photo bytea; pid bigint; ref text;
begin
 select r.plan_ref,c.id into ref,pid from public.plan_requests r join public.custom_plans c on c.plan_ref=r.plan_ref join private.instant_events i on i.plan_id=c.id where r.id=p_id and r.user_id=private.current_user_id() and r.status='approved' and r.paid_at is null and not r.is_complimentary;
 if not found or p_image is null or length(p_image)>426668 then raise exception 'Booking or image unavailable'; end if;
 perform private.lock_event_seats(ref,true);
 if ref='x1221-bhilwara-20261226' and not exists(
   select 1 from private.manual_seat_payment_intents
   where request_id=p_id and sent_at is not null and reported_at is null
 ) then raise exception 'Open Pay Here before submitting your screenshot'; end if;
 photo:=decode(p_image,'base64');
 if substring(photo from 1 for 3)<>decode('ffd8ff','hex') or substring(photo from octet_length(photo)-1)<>decode('ffd9','hex') then raise exception 'JPEG required'; end if;
 insert into private.seat_proof(request_id,jpeg) values(p_id,photo) on conflict(request_id) do nothing;
 return public.manual_seat_payment(p_id,'report');
end $function$
;
CREATE OR REPLACE FUNCTION public.review_seat_proof(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('photo',replace(encode(p.jpeg,'base64'),chr(10),''),'token',p.unique_hash,'submitted',p.created_at)
 from private.seat_proof p join public.plan_requests r on r.id=p.request_id
 where r.id=p_id and private.can_manage_plan(r.plan_ref) and r.user_id<>private.current_user_id()
 and r.paid_at is null and not r.is_complimentary and (r.status='approved' or (r.plan_ref='x1221-bhilwara-20261226' and r.status='cancelled'
   and exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null)))
$function$
;
CREATE OR REPLACE FUNCTION public.admin_record_whatsapp_payment(p_id bigint, p_ref text, p_upi_reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.custom_plans%rowtype; r public.plan_requests%rowtype; ref text := upper(trim(p_upi_reference)); total integer;
begin
 if auth.uid() is null or not coalesce(private.can_manage_plan(p_ref),false) then raise exception 'Verified event admin only' using errcode='42501'; end if;
 if ref is null or ref !~ '^[A-Z0-9]{10,32}$' then raise exception 'Enter the actual UPI transaction reference (10–32 letters/numbers)'; end if;
 perform private.lock_event_seats(p_ref,true);
 select * into e from public.custom_plans where plan_ref=p_ref for share;
 if not found or e.payment_mode<>'whatsapp' or e.price<=0 or e.price_type='free' or not private.event_ready(e) or now()>=e.booking_closes_at then raise exception 'Event is not ready for manual payment'; end if;
 select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
 if not found or r.status<>'approved' or r.is_complimentary or r.paid_at is not null or r.auto_closed_at is not null or r.refund_status is not null then raise exception 'Request is not eligible for payment'; end if;
 if exists(select 1 from public.payments p where p.request_id=r.id and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then raise exception 'Existing online payment must be reconciled first'; end if;
 total:=e.price*100*r.party_size;
 insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by) values(r.id,total,ref,auth.uid());
 update public.plan_requests set paid_amount=total,paid_at=now() where id=r.id;
end $function$
;
CREATE OR REPLACE FUNCTION public.my_event_location(p_plan_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.custom_plans; l public.event_locations; ok boolean := false;
begin
  select * into c from public.custom_plans where plan_ref = p_plan_ref and deleted_at is null;
  if not found then return null; end if;
  select * into l from public.event_locations where plan_id = c.id;
  if l.maps_url is null and l.address is null and l.meeting_point is null then return jsonb_build_object('maps_url', null, 'address', null, 'allowed', false); end if;
  if private.can_manage_plan(p_plan_ref) or private.is_plan_host(p_plan_ref) then ok := true;
  else
    if c.starts_at is null or now() < (case
      when (c.starts_at at time zone 'Asia/Kolkata')::time < time '10:00'
      then ((c.starts_at at time zone 'Asia/Kolkata')::date - 1 + time '20:00') at time zone 'Asia/Kolkata'
      else c.starts_at - interval '2 hours' end) then
      return jsonb_build_object('maps_url', null, 'address', null, 'allowed', false);
    end if;
    select true into ok from public.plan_requests pr
    where pr.plan_ref = p_plan_ref and pr.user_id = private.current_user_id()
      and pr.status in ('approved', 'attended')
      and (pr.is_complimentary or pr.paid_at is not null or c.price_type = 'free' or coalesce(c.price, 0) = 0)
    limit 1;
  end if;
  if not coalesce(ok, false) then return jsonb_build_object('maps_url', null, 'address', null, 'allowed', false, 'has_address', l.address is not null); end if;
  return jsonb_build_object('maps_url', l.maps_url, 'address', l.address, 'meeting_point', l.meeting_point, 'allowed', true);
end $function$
;
CREATE OR REPLACE FUNCTION public.submit_review(p_plan_ref text, p_rating integer, p_comment text DEFAULT ''::text, p_tags text[] DEFAULT '{}'::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := private.current_user_id(); c public.custom_plans;
  t text[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_tags, '{}')) x
                        where x = any (array['welcome', 'flowing', 'safe', 'fun', 'organised'])), '{}');
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Rating must be 1 to 5'; end if;
  select * into c from public.custom_plans where plan_ref = p_plan_ref for share;
  if c.id is null or c.status <> 'approved' or c.deleted_at is not null then
    raise exception 'This plan is unavailable for reviews' using errcode = 'check_violation';
  end if;
  if (c.created_by = me and not exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id <> me)) or exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id = me) then
    raise exception 'You cannot review an event you host or a hostless listing you created' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.plan_requests pr
    where pr.plan_ref = p_plan_ref and pr.user_id = me
      and pr.status in ('approved', 'attended') and pr.refund_status is null
      and (c.price_type = 'free' or c.price = 0 or pr.paid_at is not null or pr.is_complimentary)
    for share;
  if not found then
    raise exception 'Only confirmed free or paid bookings can review this plan' using errcode = 'insufficient_privilege';
  end if;
  if c.ends_at is null or now() < c.ends_at then
    raise exception 'Reviews open after the event ends' using errcode = 'check_violation';
  end if;
  if c.ends_at <= now() - interval '30 days' then
    raise exception 'Reviews close 30 days after the plan';
  end if;
  insert into public.host_reviews (plan_ref, event_id, host_id, user_id, rating, comment, tags)
  values (p_plan_ref, c.id, c.host_id, me, p_rating, left(trim(coalesce(p_comment, '')), 600), t)
  on conflict (plan_ref, user_id) do update set rating = excluded.rating, comment = excluded.comment, tags = excluded.tags, created_at = now();
end $function$
;
CREATE OR REPLACE FUNCTION public.reconfirm_seat(p_request_id bigint)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.plan_requests; c public.custom_plans; starts timestamptz;
begin
  select * into r from public.plan_requests where id = p_request_id and user_id = private.current_user_id();
  if not found then raise exception 'Seat not found' using errcode = 'no_data_found'; end if;
  if r.status <> 'approved' then raise exception 'Only a confirmed seat can be re-confirmed'; end if;
  select * into c from public.custom_plans where plan_ref = r.plan_ref;
  if c.id is not null then
    if c.price_type <> 'free' and coalesce(c.price, 0) > 0 and r.paid_at is null and not r.is_complimentary then raise exception 'Pay to confirm your seat first'; end if;
    starts := c.starts_at;
    if now() < starts - interval '3 days' then raise exception 'You can re-confirm in the 3 days before the plan'; end if;
    if now() > starts then raise exception 'This plan has already started'; end if;
  end if;
  update public.plan_requests set reconfirmed_at = coalesce(reconfirmed_at, now()) where id = p_request_id returning reconfirmed_at into starts;
  return starts;
end $function$
;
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
      cross join (values (24)) h(hours)
      where p.status='approved' and p.is_active and p.deleted_at is null
        and p.starts_at>now() and (p.price=0 or p.price_type='free' or r.paid_at is not null or r.is_complimentary)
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
CREATE OR REPLACE FUNCTION public.event_reminder_email_is_current(p_id bigint, p_token uuid, p_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from private.event_reminder_emails e
    join public.custom_plans p on p.plan_ref=e.plan_ref and p.starts_at=e.starts_at
    join public.plan_requests r on r.plan_ref=e.plan_ref and r.user_id=e.user_id
    join public.users u on u.id=e.user_id and not u.is_banned
    join auth.users a on a.id=u.auth_id and a.email_confirmed_at is not null
    where e.id=p_id and e.token=p_token and e.state='sending'
      and p.status='approved' and p.deleted_at is null and p.is_active and p.starts_at>now()
      and r.status='approved' and (p.price=0 or p.price_type='free' or r.paid_at is not null or r.is_complimentary)
      and private.clean_email(a.email)=p_email
      and exists (select 1 from private.app_settings where key='event_reminder_email_enabled' and value='true')
  );
$function$
;
CREATE OR REPLACE FUNCTION private.enqueue_material_event_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; k text;
begin
 if old.status<>'approved' or old.deleted_at is not null or old.ends_at<=now() then return new; end if;
 if new.status='cancelled' or new.deleted_at is not null then k:='event_cancelled';
 elsif new.status='approved' and new.is_active and
   (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at or old.area is distinct from new.area) then k:='event_changed';
 else return new; end if;
 for r in select id from public.plan_requests where plan_ref=new.plan_ref and
   (case when k='event_cancelled' then status in ('pending','waitlisted','approved')
     else status='approved' and (is_complimentary or paid_at is not null or new.price=0 or new.price_type='free') end)
 loop perform private.queue_essential_booking_email(r.id,k); end loop;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.enqueue_material_location_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;
begin
 if old.address is not distinct from new.address and old.meeting_point is not distinct from new.meeting_point and old.maps_url is not distinct from new.maps_url then return new; end if;
 for r in select p.id from public.custom_plans e join public.plan_requests p on p.plan_ref=e.plan_ref
   where e.id=new.plan_id and e.status='approved' and e.is_active and e.deleted_at is null and e.starts_at>now()
   and p.status='approved' and (p.is_complimentary or p.paid_at is not null or e.price=0 or e.price_type='free')
 loop perform private.queue_essential_booking_email(r.id,'event_changed'); end loop;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.claim_booking_emails_v2()
 RETURNS TABLE(id text, token uuid, kind text, email text, title text, plan_ref text, party_size integer, starts_at timestamp with time zone, amount integer, refund_amount integer, expired boolean)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with ready as (
 select q.id,private.clean_email(a.email) as email,r.plan_ref,
   r.status is distinct from q.booking_status
     or (q.kind in ('payment_pending','payment_review','payment_action','payment_reminder') and (r.is_complimentary or r.paid_at is not null or r.status<>'approved'))
     or (q.kind='payment_reminder' and (i.reported_at is not null or exists(select 1 from private.seat_proof s where s.request_id=r.id)
       or exists(select 1 from private.manual_booking_receipts m where m.request_id=r.id)
       or exists(select 1 from public.payments pay where pay.request_id=r.id or (pay.user_id=r.user_id and pay.plan_ref=r.plan_ref))
       or not coalesce(e.status='approved' and e.is_active and e.deleted_at is null and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),false)))
     or (q.kind='refund_recorded' and r.refund_status is distinct from 'refunded')
     or (q.kind='event_changed' and not coalesce(e.status='approved' and e.is_active and e.deleted_at is null,false))
     or (q.kind='event_cancelled' and not coalesce(e.status='cancelled' or e.deleted_at is not null,false))
     or exists(select 1 from private.booking_email_outbox newer where newer.request_id=q.request_id and newer.id>q.id) as stale
 from private.booking_email_outbox q join public.plan_requests r on r.id=q.request_id join public.users u on u.id=r.user_id
 left join auth.users a on a.id=u.auth_id and a.email_confirmed_at is not null and not u.is_banned
 left join private.manual_seat_payment_intents i on i.request_id=r.id
 left join public.custom_plans e on e.plan_ref=r.plan_ref
 where q.state='pending' and q.next_attempt_at<=now() and q.created_at>now()-interval '1 day'
 and not exists(select 1 from private.booking_email_outbox active where active.request_id=q.request_id and active.state='sending')
 order by q.next_attempt_at,q.id limit 10 for update of q skip locked
 ), claimed as (
 update private.booking_email_outbox q
 set state=case when ready.stale or nullif(trim(ready.email),'') is null then 'skipped' else 'sending' end,
 outcome=case when ready.stale then 'superseded' when nullif(trim(ready.email),'') is null then 'no_verified_email' end,
 attempts=q.attempts+1,claimed_at=now(),claim_token=gen_random_uuid()
 from ready where q.id=ready.id
 returning q.id,q.claim_token,q.kind,q.state,q.request_id,ready.email,ready.plan_ref
 )
 select c.id::text,c.claim_token,c.kind,c.email,private.plan_title(c.plan_ref),c.plan_ref,r.party_size::integer,e.starts_at,
   i.amount,f.amount,r.auto_closed_at is not null
 from claimed c join public.plan_requests r on r.id=c.request_id
 left join public.custom_plans e on e.plan_ref=r.plan_ref
 left join private.manual_seat_payment_intents i on i.request_id=r.id
 left join private.manual_seat_refunds f on f.request_id=r.id
 where c.state='sending'
$function$
;
CREATE OR REPLACE FUNCTION public.claim_booking_emails()
 RETURNS TABLE(id text, token uuid, kind text, email text, title text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with ready as (
    select q.id, private.clean_email(u.email) as email, r.plan_ref,
      r.status is distinct from q.booking_status or (q.kind = 'payment_pending' and (r.paid_at is not null or r.is_complimentary))
      or exists (select 1 from private.booking_email_outbox newer where newer.request_id = q.request_id and newer.id > q.id) as stale
    from private.booking_email_outbox q
    join public.plan_requests r on r.id = q.request_id
    join public.users m on m.id = r.user_id
    left join auth.users u on u.id = m.auth_id and u.email_confirmed_at is not null and not m.is_banned
    where q.state = 'pending' and q.next_attempt_at <= now() and q.created_at > now() - interval '1 day'
      and not exists (select 1 from private.booking_email_outbox active where active.request_id = q.request_id and active.state = 'sending')
    order by q.next_attempt_at, q.id limit 10 for update of q skip locked
  ), claimed as (
    update private.booking_email_outbox q set
      state = case when ready.stale or nullif(trim(ready.email), '') is null then 'skipped' else 'sending' end,
      outcome = case when ready.stale then 'superseded' when nullif(trim(ready.email), '') is null then 'no_verified_email' end,
      attempts = q.attempts + 1, claimed_at = now(), claim_token = gen_random_uuid()
    from ready where q.id = ready.id
    returning q.id, q.claim_token, q.kind, q.state, ready.email, ready.plan_ref
  )
  select c.id::text, c.claim_token, c.kind, c.email, private.plan_title(c.plan_ref) from claimed c where c.state = 'sending';
$function$
;
CREATE OR REPLACE FUNCTION public.admin_seat_requests_page(p_from date, p_to date, p_city text, p_host_refs text[], p_event text, p_status text, p_score integer, p_query text, p_query_refs text[], p_page integer, p_expired_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.is_team() then raise exception 'Team only' using errcode='insufficient_privilege'; end if;
 return (
 with base as materialized (
  select r.id as request_id, r.plan_ref, d.day as plan_date, coalesce(cp.city_slug, private.plan_city(r.plan_ref)) as city_slug, u.display_name, p.full_name, u.avatar_url, p.phone,
         p.instagram_url, p.linkedin_url, u.occupation, u.profile_score, p.phone_verified_at is not null as phone_verified, p.email_verified_at is not null as email_verified,
         r.status, r.party_size, r.icebreaker, r.created_at as requested_at, r.decided_at, r.paid_amount, r.paid_at, r.refund_status, r.is_complimentary,
         (r.auto_closed_at is not null and r.status = 'declined') as expired, cp.title as event_title, (r.status='approved' and r.paid_at is null and not r.is_complimentary and r.auto_closed_at is null and cp.price>0 and cp.price_type<>'free') as needs_manual_payment, (select i.reported_at from private.manual_seat_payment_intents i where i.request_id=r.id) as manual_reported_at, exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null and (r.paid_at is null or r.refund_status in ('pending','failed'))) as bollytech_refund_review
  from public.plan_requests r
  join public.users u on u.id = r.user_id
  left join public.user_private p on p.user_id = u.id
  left join public.custom_plans cp on cp.plan_ref = r.plan_ref
  cross join lateral (select coalesce(cp.starts_on, to_date(substring(r.plan_ref from '([0-9]{8})$'), 'YYYYMMDD')) as day) d
  where private.can_manage_plan(r.plan_ref)
    and (p_from is null or d.day >= p_from) and (p_to is null or d.day <= p_to)

 ), ranked as (
 select b.*, case when status='waitlisted' then count(*) filter (where status='waitlisted') over(partition by plan_ref order by requested_at,request_id) end as line_no
 from base b
 ), scoped as materialized (
 select * from ranked where (p_city is null or city_slug=p_city)
 and (p_host_refs is null or plan_ref=any(p_host_refs))
 ), matching as materialized (
 select * from scoped where (p_event is null or plan_ref=p_event)
 and (p_score is null or profile_score>=p_score)
 and (coalesce(p_query,'')='' or plan_ref=any(coalesce(p_query_refs,'{}'::text[])) or strpos(lower(concat_ws(' ',display_name,full_name,request_id,plan_ref,event_title,city_slug)),lower(p_query))>0)
 ), selected as materialized (
 select * from matching where case p_status
 when 'expired' then expired
 when 'declined' then status='declined' and not expired
 when 'bollytech_refunds' then bollytech_refund_review
 when 'payment_due' then coalesce(needs_manual_payment,false)
 when 'confirmed_seats' then status in ('approved','attended') and not coalesce(needs_manual_payment,false)
 when 'noncancelled' then status<>'cancelled'
 else coalesce(p_status,'')='' or status=p_status end
 ), active as (select * from selected where not expired or p_status='expired'),
 expired_rows as (select * from selected where expired and p_status is distinct from 'expired')
 select jsonb_build_object(
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by requested_at,request_id) from (select * from active order by requested_at,request_id limit 10 offset greatest(p_page-1,0)::bigint*10) x),'[]'::jsonb),
 'expired_items',coalesce((select jsonb_agg(to_jsonb(x) order by requested_at,request_id) from (select * from expired_rows order by requested_at,request_id limit 10 offset greatest(p_expired_page-1,0)::bigint*10) x),'[]'::jsonb),
 'total',(select count(*) from active),'expired_total',(select count(*) from expired_rows),
 'requested_seats',(select coalesce(sum(party_size),0) from selected),
 'confirmed_seats',(select coalesce(sum(party_size),0) from active where status in ('approved','attended') and not coalesce(needs_manual_payment,false)),
 'counts',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from matching where not expired group by status) a) || jsonb_build_object('payment_due',(select count(*) from matching where not expired and needs_manual_payment),'bollytech_refunds',(select count(*) from matching where bollytech_refund_review)),
 'all_count',(select count(*) from matching where not expired),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by d,ref) from (select plan_ref ref,min(plan_date) d,count(*) filter(where status<>'cancelled') n from scoped group by plan_ref) e),'[]'::jsonb)
 ));
end $function$
;
CREATE OR REPLACE FUNCTION public.conversion_summary(p_city text DEFAULT NULL::text)
 RETURNS TABLE(city text, source text, visits bigint, signups bigint, requests bigint, confirmed bigint, paid bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cutoff date := (now() at time zone 'Asia/Kolkata')::date-29;
begin
  if not coalesce(private.is_admin(),false) then raise exception 'Main admin required' using errcode='42501'; end if;
  return query
    with metrics as (
      select v.city,v.source,sum(v.visits)::bigint as visits,0::bigint as signups,0::bigint as requests,0::bigint as confirmed,0::bigint as paid
      from private.conversion_visits v where v.day>=cutoff group by v.city,v.source
      union all
      select s.city,s.source,0,count(*),0,0,0 from private.conversion_signups s where s.day>=cutoff group by s.city,s.source
      union all
      select a.city,a.source,0,0,count(*),
        count(*) filter(where r.status in ('approved','attended') and (p.price_type='free' or p.price<=0 or r.paid_at is not null or r.is_complimentary) and r.refund_status is null),
        count(*) filter(where r.status in ('approved','attended') and r.paid_at is not null and r.refund_status is null)
      from private.conversion_requests a join public.plan_requests r on r.id=a.request_id
      join public.custom_plans p on coalesce(nullif(p.plan_ref,''),'x'||p.id::text)=r.plan_ref
      where a.day>=cutoff group by a.city,a.source
    )
    select m.city,m.source,sum(m.visits)::bigint,sum(m.signups)::bigint,sum(m.requests)::bigint,sum(m.confirmed)::bigint,sum(m.paid)::bigint
    from metrics m where p_city is null or m.city=p_city group by m.city,m.source order by sum(m.visits) desc,m.city,m.source;
end $function$
;
CREATE OR REPLACE FUNCTION private.guard_manual_price_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if old.price>0 and old.price_type<>'free' and (new.price<=0 or new.price_type='free')
    and exists(select 1 from public.plan_requests r where r.plan_ref=old.plan_ref and r.status='approved' and r.paid_at is null and not r.is_complimentary)
 then raise exception 'Resolve approved unpaid bookings before converting this event to free'; end if;
 return new;
end $function$
;

-- Assigned host and guest-management cohost may distinguish complimentary passes without treating them as paid.
create function public.host_bollytech_complimentary_ids(p_plan_ref text) returns bigint[]
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or p_plan_ref is distinct from 'x1221-bhilwara-20261226' or not coalesce(private.is_plan_host(p_plan_ref) or private.can_cohost(p_plan_ref,'guests'),false) then raise exception 'Assigned host only' using errcode='42501'; end if;
 return coalesce((select array_agg(r.id) from public.plan_requests r where r.plan_ref=p_plan_ref and r.is_complimentary),'{}'::bigint[]);
end $$;
revoke all on function public.host_bollytech_complimentary_ids(text) from public,anon,authenticated;
grant execute on function public.host_bollytech_complimentary_ids(text) to authenticated;


-- Only new complimentary QR requests require manual review. Existing records and paid flow stay intact.

set local lock_timeout='5s';
CREATE OR REPLACE FUNCTION private.instant_seat()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare prev text:=current_setting('meetra.queue',true); c public.custom_plans;
begin
 if new.is_complimentary then return new; end if;
 if new.status <> 'pending' or (tg_op='UPDATE' and old.status not in ('cancelled','waitlisted')) then return new; end if;
 select p.* into c from public.custom_plans p where p.plan_ref=new.plan_ref
   and (exists(select 1 from private.instant_events i where i.plan_id=p.id)
     or exists(select 1 from private.invite_events i where i.plan_id=p.id));
 if not found or not coalesce(private.event_ready(c),false) or new.auto_closed_at is not null or now()>=least(c.starts_at,c.booking_closes_at) then return new; end if;
 perform private.lock_event_seats(new.plan_ref,true);
 if private.confirmed_event_seats(new.plan_ref)+new.party_size>c.seats or exists(select 1 from public.plan_requests where plan_ref=new.plan_ref and status='waitlisted' and auto_closed_at is null and (created_at,id)<(new.created_at,new.id)) then return new; end if;
 perform set_config('meetra.queue','1',true);
 update public.plan_requests set status='approved' where id=new.id and status='pending' and paid_at is null;
 perform set_config('meetra.queue',coalesce(prev,''),true);
 return new;
end $function$;
create or replace function private.guard_complimentary_marker() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.is_complimentary is distinct from new.is_complimentary then raise exception 'Complimentary admission cannot be changed on an existing booking'; end if;
 if old.is_complimentary and (old.user_id is distinct from new.user_id or old.plan_ref is distinct from new.plan_ref) then raise exception 'Complimentary admission cannot be transferred'; end if;
 if old.is_complimentary and new.status in ('approved','attended') and old.status not in ('approved','attended') then
  if new.status <> 'approved' or auth.uid() is null or not coalesce(private.can_manage_plan(old.plan_ref) or private.is_plan_host(old.plan_ref),false) then
   raise exception 'Only the assigned host or event admin may approve a creator invitation' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
create or replace function public.claim_bollytech_invitation(p_token uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare who uuid:=private.current_user_id(); c private.bollytech_complimentary_campaign; e public.custom_plans; existing public.plan_requests; new_id bigint;
begin
 if auth.uid() is null or who is null or not exists(select 1 from auth.users a where a.id=auth.uid() and a.email_confirmed_at is not null) then raise exception 'Sign in with a verified account first' using errcode='42501'; end if;
 select * into c from private.bollytech_complimentary_campaign where token=p_token;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 perform private.lock_event_seats(c.plan_ref,true);
 select * into c from private.bollytech_complimentary_campaign where token=p_token for update;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 select * into existing from public.plan_requests where plan_ref=c.plan_ref and user_id=who and is_complimentary;
 if found then
   if existing.status in ('pending','waitlisted','approved','attended') then return existing.id; end if;
   raise exception 'This complimentary invitation was already used';
 end if;
 select * into e from public.custom_plans where plan_ref=c.plan_ref for share;
 if not found or not c.enabled or not coalesce(private.event_ready(e),false) or e.status<>'approved' or not e.is_active or e.deleted_at is not null or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then raise exception 'This invitation is closed'; end if;
 if (select count(*) from public.plan_requests r where r.plan_ref=c.plan_ref and r.is_complimentary)>=c.claim_limit then raise exception 'Complimentary invitations are full'; end if;
 if private.confirmed_event_seats(c.plan_ref)>=e.seats or exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.status='waitlisted' and r.auto_closed_at is null) then raise exception 'No invitation seat is currently available'; end if;
 if exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.user_id=who and r.status not in ('cancelled','declined')) then raise exception 'You already have a booking; manage it from Your Plans'; end if;
 insert into public.plan_requests(plan_ref,user_id,party_size,bollytech_pass_size,is_complimentary,status)
 values(c.plan_ref,who,1,1,true,'pending') returning id into new_id;
 if not exists(select 1 from public.plan_requests where id=new_id and status in ('pending','waitlisted')) then raise exception 'Your invitation request could not be submitted. Please try again later'; end if;
 return new_id;
end $$;

CREATE OR REPLACE FUNCTION private.queue_essential_booking_email(p_request bigint, p_kind text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.plan_requests%rowtype; previous record;
begin
 if not exists(select 1 from private.app_settings where key='booking_email_relay_enabled' and value='true')
    and (not exists(select 1 from private.app_settings where key='booking_email_url' and value<>'')
      or not exists(select 1 from private.app_settings where key='booking_email_hook_secret' and value<>'')) then return; end if;
 select * into r from public.plan_requests where id=p_request;
 if not found then return; end if;
 select kind,booking_status,state into previous from private.booking_email_outbox where request_id=r.id order by id desc limit 1;
 -- Changes to queue position are in-app updates, not fresh emails.
 if p_kind in ('requested','waitlisted') and exists(select 1 from private.booking_email_outbox
     where request_id=r.id and kind in ('requested','waitlisted') and state in ('sending','sent','uncertain')) then return; end if;
 if p_kind='payment_reminder' and exists(select 1 from private.booking_email_outbox where request_id=r.id and kind=p_kind) then return; end if;
 if p_kind<>'event_changed' and previous.kind=p_kind and previous.booking_status=r.status
    and previous.state in ('pending','sending','sent','uncertain') then return; end if;
 if p_kind='event_cancelled' and exists(select 1 from private.booking_email_outbox where request_id=r.id and kind=p_kind and state in ('pending','sending','sent','uncertain')) then
   -- Preserve a pending cancellation message when the underlying seat status changes.
   update private.booking_email_outbox set booking_status=r.status where request_id=r.id and kind=p_kind and state='pending';
   return;
 end if;
 update private.booking_email_outbox set state='skipped',outcome='superseded' where request_id=r.id and state='pending';
 insert into private.booking_email_outbox(request_id,booking_status,kind) values(r.id,r.status,p_kind);
end $function$
;
revoke all on function private.queue_essential_booking_email(bigint,text) from public,anon,authenticated;
revoke all on function public.review_seat_proof(bigint) from public,anon; grant execute on function public.review_seat_proof(bigint) to authenticated;
