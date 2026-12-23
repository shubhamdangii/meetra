create table private.instant_events(plan_id bigint primary key references public.custom_plans on delete cascade);
revoke all on private.instant_events from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.admin_save_event_draft(p_id bigint, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare instant boolean := coalesce(p_payload->'instant_join'='true'::jsonb,false); r public.custom_plans; n public.custom_plans; nid bigint;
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
    if instant then insert into private.instant_events values(nid); end if;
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
  return p_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.host_save_event_draft(p_id bigint, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare instant boolean := coalesce(p_payload->'instant_join'='true'::jsonb,false); me bigint := private.my_host_id(); h public.host_profiles; r public.custom_plans; n public.custom_plans; nid bigint;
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
    if instant then insert into private.instant_events values(nid); end if;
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
  return p_id;
end $function$
;
create or replace function private.instant_seat() returns trigger language plpgsql security definer set search_path='' as $$
declare prev text:=current_setting('meetra.queue',true); c public.custom_plans;
begin
 if new.status <> 'pending' or (tg_op='UPDATE' and old.status <> 'cancelled') then return new; end if;
 select p.* into c from public.custom_plans p join private.instant_events i on i.plan_id=p.id where p.plan_ref=new.plan_ref;
 if not found or not coalesce(private.event_ready(c),false) or new.auto_closed_at is not null or now()>=least(c.starts_at,c.booking_closes_at) then return new; end if;
 perform private.lock_event_seats(new.plan_ref,true);
 if private.confirmed_event_seats(new.plan_ref)+new.party_size>c.seats or exists(select 1 from public.plan_requests where plan_ref=new.plan_ref and status='waitlisted' and auto_closed_at is null) then return new; end if;
 perform set_config('meetra.queue','1',true);
 update public.plan_requests set status='approved' where id=new.id and status='pending' and paid_at is null;
 perform set_config('meetra.queue',coalesce(prev,''),true);
 return new;
end $$;
revoke all on function private.instant_seat() from public,anon,authenticated;
create trigger ab_instant_join after insert or update of status on public.plan_requests for each row execute function private.instant_seat();
CREATE OR REPLACE FUNCTION private.notify_seat_review_team()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.custom_plans%rowtype; host_uid uuid; recipient uuid;
begin
  if new.status not in ('pending','waitlisted') then return new; end if;
  if tg_op='UPDATE' and old.status<>'cancelled' then return new; end if;
  select * into e from public.custom_plans where plan_ref=new.plan_ref and deleted_at is null for share;
  if not found then return new; end if;
  if new.status='pending' and exists(select 1 from private.instant_events i where i.plan_id=e.id) and exists(select 1 from public.plan_requests where id=new.id and status='approved') then return new; end if;
  select h.user_id into host_uid from public.host_profiles h join public.users u on u.id=h.user_id
    where h.id=e.host_id and h.status='active' and h.deleted_at is null and not u.is_banned;
  if host_uid is not null then
    perform private.notify(host_uid,'host_seat_review','New seat request','A booking request needs review in your host desk.','/host/');
  end if;
  for recipient in
    select private.main_admin_ids()
    union select ca.user_id from public.city_admins ca join public.users u on u.id=ca.user_id
      join auth.users a on a.id=u.auth_id where ca.city_slug=e.city_slug and not u.is_banned and a.email_confirmed_at is not null
  loop
    if recipient is distinct from host_uid then
      perform private.notify(recipient,'team_seat_review','New seat request','A booking request needs review in the admin desk.','/admin/');
    end if;
  end loop;
  return new;
end $function$
;
create table private.seat_proof(request_id bigint primary key references public.plan_requests on delete cascade, jpeg bytea not null check(octet_length(jpeg) between 200 and 320000), created_at timestamptz not null default now(),unique_hash text generated always as (encode(sha256(jpeg),'hex')) stored unique);
revoke all on private.seat_proof from public,anon,authenticated;
select cron.schedule('seat-proof-retention','18 2 * * *',$job$delete from private.seat_proof where created_at<now()-interval '14 days'$job$);
alter table private.manual_booking_receipts alter column upi_reference drop not null,add column screenshot_review boolean not null default false, add constraint receipt_evidence check ((upi_reference is null)=screenshot_review);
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
 ref text:=upper(trim(p_reference)); recipient uuid; verified_email text; warn text; state text;
begin
 if who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','read_admin','prepare','sent','report','confirm','review_image','unmatched','refund') then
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
 select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 select * into receipt from private.manual_booking_receipts where request_id=r.id;
 conflict:=exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
   and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded'));
 total:=coalesce(receipt.amount,intent.amount,e.price::bigint*100*r.party_size);
 refund_due:=receipt.request_id is not null and r.refund_status in ('pending','failed') and (r.status in ('cancelled','declined') or e.status='cancelled');
 available:=coalesce(r.status='approved' and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null
   and e.price>0 and e.price_type<>'free' and private.event_ready(e)
   and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
   and not conflict and total between 1 and 2147483647
   and (intent.request_id is null or (intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at)),false);
 warn:=case when conflict and r.paid_at is null then 'An earlier online payment needs reconciliation. Do not pay again; contact Minglos.'
   when not available and r.paid_at is null then 'Payment is not available. If you already paid, contact Minglos; do not pay again.'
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
   if not available then raise exception '%',coalesce(warn,'Payment is unavailable'); end if;
   if p_action='prepare' then
     insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
     values(r.id,total::integer,r.party_size,r.decided_at) on conflict(request_id) do nothing;
   else
     if intent.request_id is null then raise exception 'Wait for Minglos to prepare payment instructions'; end if;
     if p_action='sent' then
       update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()),sent_by=coalesce(sent_by,who) where request_id=r.id;
     elsif p_action='report' then
       if exists(select 1 from private.instant_events where plan_id=e.id) and not exists(select 1 from private.seat_proof where request_id=r.id) then raise exception 'Attach your screenshot first'; end if;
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
       if r.user_id=who or p_paise is distinct from intent.amount or intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id and unique_hash=p_reference) then raise exception 'Review the current screenshot for another guest before approving'; end if;
       insert into private.manual_booking_receipts(request_id,amount,recorded_by,screenshot_review) values(r.id,intent.amount,auth.uid(),true);
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('screenshot_accepted','seat_request',r.id::text,'Pass released by screenshot review only',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false,'image_review',true);
     elsif p_action='confirm' then
       if r.user_id=who then raise exception 'A different authorized admin must verify your own payment' using errcode='42501'; end if;
       if ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
         raise exception 'Enter the actual bank transaction reference and exact received amount';
       end if;
       -- A reference can settle only one booking. No external payment API or fake gateway IDs.
       insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
       values(r.id,intent.amount,ref,auth.uid());
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('manual_payment_confirmed','seat_request',r.id::text,'Bank credit verified and booking confirmed',
         jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount,'method','merchant_upi'));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false);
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
 return jsonb_build_object('instant',exists(select 1 from private.instant_events where plan_id=e.id),'image_review',receipt.screenshot_review,'state',state,'paise',total,'available',available,
   'deadline',least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'warning',warn,'refund_due',coalesce(refund_due,false),'prepared',intent.request_id is not null,'sent_at',intent.sent_at,
   'reported_at',intent.reported_at,'email',case when staff_action then verified_email else null end);
exception when unique_violation then
 raise exception 'This payment reference is already recorded. Reconcile the transaction before continuing.';
end $function$
;
create function public.submit_seat_proof(p_id bigint,p_image text) returns jsonb language plpgsql security definer set search_path='' as $$
declare photo bytea; pid bigint; ref text;
begin
 select r.plan_ref,c.id into ref,pid from public.plan_requests r join public.custom_plans c on c.plan_ref=r.plan_ref join private.instant_events i on i.plan_id=c.id where r.id=p_id and r.user_id=private.current_user_id() and r.status='approved' and r.paid_at is null;
 if not found or p_image is null or length(p_image)>426668 then raise exception 'Booking or image unavailable'; end if;
 perform private.lock_event_seats(ref,true);
 photo:=decode(p_image,'base64');
 if substring(photo from 1 for 3)<>decode('ffd8ff','hex') or substring(photo from octet_length(photo)-1)<>decode('ffd9','hex') then raise exception 'JPEG required'; end if;
 insert into private.seat_proof(request_id,jpeg) values(p_id,photo) on conflict(request_id) do nothing;
 return public.manual_seat_payment(p_id,'report');
end $$;
create function public.review_seat_proof(p_id bigint) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('photo',replace(encode(p.jpeg,'base64'),chr(10),''),'token',p.unique_hash,'submitted',p.created_at) from private.seat_proof p join public.plan_requests r on r.id=p.request_id where r.id=p_id and private.can_manage_plan(r.plan_ref) and r.user_id<>private.current_user_id() and r.paid_at is null and r.status='approved'
$$;
revoke all on function public.submit_seat_proof(bigint,text),public.review_seat_proof(bigint) from public,anon;
grant execute on function public.submit_seat_proof(bigint,text),public.review_seat_proof(bigint) to authenticated;
insert into private.instant_events select id from public.custom_plans where id=1139 and plan_ref='x1139-bhilwara-20261226';