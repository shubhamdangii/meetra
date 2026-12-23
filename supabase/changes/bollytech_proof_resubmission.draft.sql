-- BollyTech proof replacement draft. Disposable tests only; not a production migration.
-- Retain rejected evidence fingerprints and original retention deadline; never approve from an image.
begin;
set local lock_timeout='5s';

create table private.bollytech_rejected_proofs (
  unique_hash text primary key check (unique_hash ~ '^[0-9a-f]{64}$'),
  request_id bigint not null references public.plan_requests(id) on delete cascade,
  submitted_at timestamptz not null,
  rejected_at timestamptz not null default now(),
  rejected_by uuid not null,
  jpeg bytea check (jpeg is null or (octet_length(jpeg) between 200 and 320000 and encode(sha256(jpeg),'hex')=unique_hash))
);
alter table private.bollytech_rejected_proofs enable row level security;
revoke all on private.bollytech_rejected_proofs from public,anon,authenticated;
create index bollytech_rejected_proofs_request on private.bollytech_rejected_proofs(request_id);
select cron.schedule('bollytech-rejected-proof-retention','18 2 * * *',$job$
  update private.bollytech_rejected_proofs set jpeg=null where jpeg is not null and submitted_at<now()-interval '14 days'
$job$);

-- Preserve duplicate detection across original and archived proofs, including concurrent uploads.
create function private.guard_rejected_proof_hash() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare h text:=encode(sha256(new.jpeg),'hex');
begin
  perform pg_advisory_xact_lock(hashtextextended('seat-proof-hash:'||h,0));
  if exists(select 1 from private.bollytech_rejected_proofs p where p.unique_hash=h) then
    raise exception 'This screenshot was already rejected. Upload a different receipt.';
  end if;
  return new;
end $fn$;
revoke all on function private.guard_rejected_proof_hash() from public,anon,authenticated;
create trigger guard_rejected_proof_hash before insert or update of jpeg on private.seat_proof
  for each row execute function private.guard_rejected_proof_hash();

create function private.bollytech_proof_rejected(p_id bigint) returns boolean
language sql stable security definer set search_path='' as $fn$
  select exists(select 1 from private.seat_proof s join private.bollytech_rejected_proofs p
       on p.request_id=s.request_id and p.unique_hash=s.unique_hash where s.request_id=p_id)
$fn$;
revoke all on function private.bollytech_proof_rejected(bigint) from public,anon,authenticated;

-- Reject the precise image a different authorized admin reviewed, only on an active unpaid booking.
-- Keep the current image available for cancellation reconciliation until a replacement is supplied.
create function public.bollytech_reject_seat_proof(p_id bigint,p_token text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  s private.seat_proof%rowtype; i private.manual_seat_payment_intents%rowtype;
  who uuid:=private.current_user_id();
begin
  if who is null or not coalesce(private.can_manage_plan('x1139-bhilwara-20261226'),false) then
    raise exception 'Booking unavailable' using errcode='42501';
  end if;
  perform private.lock_event_seats('x1139-bhilwara-20261226',true);
  select * into r from public.plan_requests where id=p_id and plan_ref='x1139-bhilwara-20261226' for update;
  if not found or r.user_id=who or not coalesce(private.can_manage_plan(r.plan_ref),false) then raise exception 'Booking unavailable' using errcode='42501'; end if;
  select * into e from public.custom_plans where plan_ref=r.plan_ref for share;
  select * into i from private.manual_seat_payment_intents where request_id=r.id;
  select * into s from private.seat_proof where request_id=r.id for update;
  if r.status<>'approved' or r.paid_at is not null or r.refund_status is not null or r.auto_closed_at is not null
    or not coalesce(private.event_ready(e),false) or now()>=e.ends_at
    or i.reported_at is null or s.request_id is null or s.unique_hash is distinct from p_token
    or exists(select 1 from private.manual_booking_receipts where request_id=r.id)
    or exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
       and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then
    raise exception 'This screenshot cannot be rejected. Refresh and review the current booking.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('seat-proof-hash:'||s.unique_hash,0));
  if exists(select 1 from private.bollytech_rejected_proofs p where p.unique_hash=s.unique_hash) then
    raise exception 'This screenshot was already rejected';
  end if;
  insert into private.bollytech_rejected_proofs(unique_hash,request_id,submitted_at,rejected_by,jpeg)
    values(s.unique_hash,r.id,s.created_at,auth.uid(),s.jpeg);
  perform private.log('bollytech_proof_rejected','seat_request',r.id::text,'Replacement receipt requested, no credit or refund confirmed',jsonb_build_object('plan_ref',r.plan_ref,'proof_hash',s.unique_hash));
  perform private.notify(r.user_id,'payment_review','Corrected screenshot needed','Upload a clearer receipt for your existing BollyTech payment. Do not pay again.','/saved/');
  return public.manual_seat_payment(r.id,'read_admin');
end $fn$;
revoke all on function public.bollytech_reject_seat_proof(bigint,text) from public,anon;
grant execute on function public.bollytech_reject_seat_proof(bigint,text) to authenticated;

-- Serialize the replacement and cancellation with the same event and booking locks.
create function private.bollytech_replacement_booking(p_id bigint) returns public.plan_requests
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  i private.manual_seat_payment_intents%rowtype; who uuid:=private.current_user_id();
begin
  if who is null then raise exception 'Booking unavailable' using errcode='42501'; end if;
  perform private.lock_event_seats('x1139-bhilwara-20261226',true);
  select * into r from public.plan_requests where id=p_id and plan_ref='x1139-bhilwara-20261226'
    and user_id=who for update;
  if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
  select * into e from public.custom_plans where plan_ref=r.plan_ref for share;
  select * into i from private.manual_seat_payment_intents where request_id=r.id;
  if r.status<>'approved' or r.paid_at is not null or r.refund_status is not null or r.auto_closed_at is not null
    or not coalesce(private.event_ready(e),false) or now()>=e.ends_at
    or i.reported_at is null or i.sent_at is null or i.party_size is distinct from r.party_size
    or i.approval_at is distinct from r.decided_at
    or not private.bollytech_proof_rejected(r.id)
    or exists(select 1 from private.manual_booking_receipts where request_id=r.id)
    or exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
       and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then
    raise exception 'Screenshot replacement is unavailable. Contact Minglos; do not pay again.';
  end if;
  return r;
end $fn$;
revoke all on function private.bollytech_replacement_booking(bigint) from public,anon,authenticated;

-- Return the already-shown QR solely for local OCR recipient comparison. The UI never displays it again.
create function public.bollytech_replacement_qr(p_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype;
begin
  r:=private.bollytech_replacement_booking(p_id);
  return (select jsonb_build_object('image',replace(encode(q.jpeg,'base64'),chr(10),''),'paise',i.amount)
    from private.bollytech_upi_qr q join public.custom_plans e on e.id=q.plan_id
    join private.manual_seat_payment_intents i on i.request_id=r.id where e.plan_ref=r.plan_ref);
end $fn$;
revoke all on function public.bollytech_replacement_qr(bigint) from public,anon;
grant execute on function public.bollytech_replacement_qr(bigint) to authenticated;

create function public.bollytech_resubmit_seat_proof(p_id bigint,p_image text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype; photo bytea; h text; recipient uuid; city text;
begin
  r:=private.bollytech_replacement_booking(p_id);
  if p_image is null or length(p_image)>426668 then raise exception 'Image unavailable'; end if;
  photo:=decode(p_image,'base64');
  if octet_length(photo) not between 200 and 320000
    or substring(photo from 1 for 3)<>decode('ffd8ff','hex')
    or substring(photo from octet_length(photo)-1)<>decode('ffd9','hex') then raise exception 'JPEG required'; end if;
  h:=encode(sha256(photo),'hex');
  update private.seat_proof set jpeg=photo,created_at=now() where request_id=r.id;
  if not found then raise exception 'Screenshot no longer available. Contact Minglos.'; end if;
  update private.manual_seat_payment_intents set reported_at=now(),unmatched_at=null where request_id=r.id;
  select city_slug into city from public.custom_plans where plan_ref=r.plan_ref;
  for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=city loop
    perform private.notify(recipient,'team_seat_review','BollyTech replacement screenshot','Review the corrected receipt and actual bank credit for booking #'||r.id||'.','/admin/');
  end loop;
  perform private.log('bollytech_proof_resubmitted','seat_request',r.id::text,'Replacement screenshot awaiting credit verification',jsonb_build_object('plan_ref',r.plan_ref,'proof_hash',h));
  return public.manual_seat_payment(r.id,'read');
exception when unique_violation then
  raise exception 'This screenshot is already recorded. Contact Minglos; do not pay again.';
end $fn$;
revoke all on function public.bollytech_resubmit_seat_proof(bigint,text) from public,anon;
grant execute on function public.bollytech_resubmit_seat_proof(bigint,text) to authenticated;

-- Keep the existing payment function and permissions. Assert exact anchors, to fail closed if source changes.
-- Cancellation reconciliation still permits matching actual credit for a rejected receipt.
do $patch$
declare f text; old_f text; anchor text;
begin
  f:=pg_get_functiondef('public.manual_seat_payment(bigint,text,text,integer)'::regprocedure);
  anchor:='if onsite and (intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id)) then';
  old_f:=f;
  f:=replace(f,anchor,'if onsite and (intent.reported_at is null or private.bollytech_proof_rejected(r.id) or not exists(select 1 from private.seat_proof where request_id=r.id)) then');
  if f=old_f then raise exception 'Active proof confirmation guard changed'; end if;
  old_f:=f;
  f:=replace(f,'when intent.unmatched_at is not null then ''unmatched''',
      'when onsite and private.bollytech_proof_rejected(r.id) then ''proof_rejected''
       when intent.unmatched_at is not null then ''unmatched''');
  if f=old_f then raise exception 'Payment state projection changed'; end if;
  execute f;
end $patch$;
commit;
