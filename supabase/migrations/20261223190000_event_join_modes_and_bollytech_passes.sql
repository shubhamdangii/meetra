-- BollyTech passes and on-site manual UPI. Provision the original payment QR privately.
alter table public.plan_requests
  add column bollytech_pass_size smallint,
  drop constraint plan_requests_party_size_check,
  add constraint plan_requests_party_size_check check (
    (bollytech_pass_size is null and party_size in (1,2)) or
    (bollytech_pass_size is not null and plan_ref='x1139-bhilwara-20261226'
      and party_size=bollytech_pass_size and party_size in (1,2,4))
  );
grant select (bollytech_pass_size), insert (bollytech_pass_size), update (bollytech_pass_size)
on public.plan_requests to authenticated;
alter table private.manual_seat_payment_intents drop constraint manual_seat_payment_intents_party_size_check,
  add constraint manual_seat_payment_intents_party_size_check check (party_size in (1,2,4));

create function private.bollytech_price(size integer) returns integer
language sql immutable set search_path='' as $$
  select case size when 1 then 99900 when 2 then 499900 when 4 then 999900 end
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
    when a.plan_id is not null then 'instant' else 'review' end,'invite_emails',coalesce(i.emails,'{}'), 'qr_ready',p.plan_ref='x1139-bhilwara-20261226'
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
    if old.plan_ref='x1139-bhilwara-20261226' and old.paid_at is null and new.status='cancelled'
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
  if new.plan_ref='x1139-bhilwara-20261226' and new.bollytech_pass_size is null then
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
  perform private.lock_event_seats('x1139-bhilwara-20261226',true);
  select id into pid from public.custom_plans where plan_ref='x1139-bhilwara-20261226';
  if not found then raise exception 'BollyTech event unavailable'; end if;
  if exists(select 1 from private.bollytech_upi_qr where plan_id=pid) and exists(
    select 1 from private.manual_seat_payment_intents i join public.plan_requests r on r.id=i.request_id
    where r.plan_ref='x1139-bhilwara-20261226' and i.sent_at is not null
  ) then raise exception 'QR was already shown to guests. Resolve outstanding payments before changing it'; end if;
  insert into private.bollytech_upi_qr values(pid,photo) on conflict(plan_id) do update set jpeg=excluded.jpeg;
end $$;
revoke all on function public.admin_set_bollytech_upi_qr(text) from public,anon;
grant execute on function public.admin_set_bollytech_upi_qr(text) to authenticated;

insert into private.instant_events select id from public.custom_plans
where plan_ref='x1139-bhilwara-20261226' on conflict do nothing;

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
 onsite:=e.plan_ref='x1139-bhilwara-20261226';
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
 if ref='x1139-bhilwara-20261226' and not exists(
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
