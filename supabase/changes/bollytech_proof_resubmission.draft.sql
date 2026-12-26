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
  replaced_at timestamptz,
  jpeg bytea check (jpeg is null or (octet_length(jpeg) between 200 and 320000 and encode(sha256(jpeg),'hex')=unique_hash))
);
alter table private.bollytech_rejected_proofs enable row level security;
revoke all on private.bollytech_rejected_proofs from public,anon,authenticated,service_role;
create index bollytech_rejected_proofs_request on private.bollytech_rejected_proofs(request_id);
create unique index bollytech_one_pending_proof_rejection on private.bollytech_rejected_proofs(request_id) where replaced_at is null;
select cron.schedule('bollytech-rejected-proof-retention','18 2 * * *',$job$
  update private.bollytech_rejected_proofs set jpeg=null where jpeg is not null and submitted_at<now()-interval '14 days'
$job$);

-- Both active writes and archive inserts acquire the same hash lock after the
-- booking/event locks. An advisory lock alone cannot refresh a REPEATABLE READ
-- snapshot. Touch a persistent fingerprint row as well: a stale snapshot must
-- retry before consulting either ledger, even if the old active image vanished.
-- Do not store raw images or booking identifiers in this lock table.
create table private.bollytech_proof_hash_locks (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  touched_at timestamptz not null
);
alter table private.bollytech_proof_hash_locks enable row level security;
revoke all on private.bollytech_proof_hash_locks from public,anon,authenticated,service_role;

create function private.lock_bollytech_proof_hash(h text) returns void
language plpgsql security definer set search_path='' as $fn$
begin
  if not pg_try_advisory_xact_lock(hashtextextended('seat-proof-hash:'||h,0)) then
    raise exception 'This screenshot is being reviewed. Refresh and retry.' using errcode='55P03';
  end if;
  insert into private.bollytech_proof_hash_locks(fingerprint,touched_at)
    values(h,clock_timestamp()) on conflict(fingerprint) do update set touched_at=excluded.touched_at;
end $fn$;
revoke all on function private.lock_bollytech_proof_hash(text) from public,anon,authenticated,service_role;

create function private.guard_rejected_proof_hash() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare h text:=encode(sha256(new.jpeg),'hex');
begin
  perform private.lock_bollytech_proof_hash(h);
  if exists(select 1 from private.bollytech_rejected_proofs p where p.unique_hash=h) then
    raise exception 'This screenshot was already rejected. Upload a different receipt.';
  end if;
  return new;
end $fn$;
revoke all on function private.guard_rejected_proof_hash() from public,anon,authenticated,service_role;
create trigger guard_rejected_proof_hash before insert or update of jpeg on private.seat_proof
  for each row execute function private.guard_rejected_proof_hash();

-- The archive may intentionally coexist with its own current active proof.
-- It must never archive a different booking's image. Lock on INSERT even for
-- privileged callers so no alternate archive writer bypasses serialization.
create function private.guard_bollytech_archive_hash() returns trigger
language plpgsql security definer set search_path='' as $fn$
begin
  perform private.lock_bollytech_proof_hash(new.unique_hash);
  if not exists(select 1 from private.seat_proof p where p.request_id=new.request_id
    and p.unique_hash=new.unique_hash and p.created_at=new.submitted_at) then
    raise exception 'Only the current booking screenshot can be archived';
  end if;
  return new;
end $fn$;
revoke all on function private.guard_bollytech_archive_hash() from public,anon,authenticated,service_role;
create trigger guard_bollytech_archive_hash before insert on private.bollytech_rejected_proofs
  for each row execute function private.guard_bollytech_archive_hash();

create function private.bollytech_proof_rejected(p_id bigint) returns boolean
language sql stable security definer set search_path='' as $fn$
  select exists(select 1 from private.bollytech_rejected_proofs p where p.request_id=p_id and p.replaced_at is null)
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
  if not found or r.is_complimentary or r.user_id=who or not coalesce(private.can_manage_plan(r.plan_ref),false) then raise exception 'Booking unavailable' using errcode='42501'; end if;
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
  if private.bollytech_proof_rejected(r.id) or exists(select 1 from private.bollytech_rejected_proofs p where p.unique_hash=s.unique_hash) then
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

-- An outstanding rejection persists independently of the 14-day raw image expiry.
create function private.bollytech_replacement_available(p_id bigint) returns boolean
language sql stable security definer set search_path='' as $fn$
  select exists(select 1 from public.plan_requests r
    join public.custom_plans e on e.plan_ref=r.plan_ref
    join private.manual_seat_payment_intents i on i.request_id=r.id
    where r.id=p_id and r.plan_ref='x1139-bhilwara-20261226' and not r.is_complimentary and r.status='approved'
    and r.paid_at is null and r.refund_status is null and r.auto_closed_at is null
    and private.event_ready(e) and now()<e.ends_at
    and i.reported_at is not null and i.sent_at is not null and i.party_size=r.party_size
    and i.approval_at is not distinct from r.decided_at
    and private.bollytech_proof_rejected(r.id)
    and not exists(select 1 from private.manual_booking_receipts where request_id=r.id)
    and not exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
      and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')))
$fn$;
revoke all on function private.bollytech_replacement_available(bigint) from public,anon,authenticated;

-- Serialize the replacement and cancellation with the same event and booking locks.
create function private.bollytech_replacement_booking(p_id bigint) returns public.plan_requests
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype; who uuid:=private.current_user_id();
begin
  if who is null then raise exception 'Booking unavailable' using errcode='42501'; end if;
  perform private.lock_event_seats('x1139-bhilwara-20261226',true);
  select * into r from public.plan_requests where id=p_id and plan_ref='x1139-bhilwara-20261226'
    and user_id=who and not is_complimentary for update;
  if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
  if not private.bollytech_replacement_available(r.id) then
    raise exception 'Screenshot replacement is unavailable. Contact Minglos; do not pay again.';
  end if;
  return r;
end $fn$;
revoke all on function private.bollytech_replacement_booking(bigint) from public,anon,authenticated;

-- The same authorized owner already received this immutable QR. Return it only for local OCR; never render a second payment action. No new payee or new recipient permission.
create function public.bollytech_replacement_qr(p_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype;
begin
  r:=private.bollytech_replacement_booking(p_id);
  return (select jsonb_build_object('image',replace(encode(q.jpeg,'base64'),chr(10),''),'paise',i.amount,'rejection_token',p.unique_hash)
    from private.bollytech_upi_qr q join public.custom_plans e on e.id=q.plan_id
    join private.manual_seat_payment_intents i on i.request_id=r.id
    join private.bollytech_rejected_proofs p on p.request_id=r.id and p.replaced_at is null where e.plan_ref=r.plan_ref);
end $fn$;
revoke all on function public.bollytech_replacement_qr(bigint) from public,anon;
grant execute on function public.bollytech_replacement_qr(bigint) to authenticated;

create function public.bollytech_resubmit_seat_proof(p_id bigint,p_image text,p_token text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare r public.plan_requests%rowtype; photo bytea; h text; recipient uuid; city text;
begin
  r:=private.bollytech_replacement_booking(p_id);
  if p_token is null or not exists(select 1 from private.bollytech_rejected_proofs p where p.request_id=r.id and p.replaced_at is null and p.unique_hash=p_token) then
    raise exception 'The rejection changed. Refresh and review the current request.';
  end if;
  if p_image is null or length(p_image)>426668 then raise exception 'Image unavailable'; end if;
  photo:=decode(p_image,'base64');
  if octet_length(photo) not between 200 and 320000
    or substring(photo from 1 for 3)<>decode('ffd8ff','hex')
    or substring(photo from octet_length(photo)-1)<>decode('ffd9','hex') then raise exception 'JPEG required'; end if;
  h:=encode(sha256(photo),'hex');
  insert into private.seat_proof(request_id,jpeg) values(r.id,photo)
    on conflict(request_id) do update set jpeg=excluded.jpeg,created_at=now();
  update private.bollytech_rejected_proofs set replaced_at=now() where request_id=r.id and unique_hash=p_token and replaced_at is null;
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
revoke all on function public.bollytech_resubmit_seat_proof(bigint,text,text) from public,anon;
grant execute on function public.bollytech_resubmit_seat_proof(bigint,text,text) to authenticated;

-- Keep the existing payment function and permissions. Assert exact anchors, to fail closed if source changes.
-- Cancellation reconciliation still permits matching actual credit for a rejected receipt.
do $patch$
declare f text; old_f text; anchor text;
begin
  f:=pg_get_functiondef('public.manual_seat_payment(bigint,text,text,integer)'::regprocedure);
  -- Existing endpoint signature stays unchanged; the new staff action carries both bank ref and proof hash.
  old_f:=f;
  f:=replace(f,'p_action not in (''read'',''read_admin'',''prepare'',''sent'',''report'',''confirm'',''review_image'',''unmatched'',''refund'',''open_qr'',''confirm_cancelled'',''close_unpaid'')',
     'p_action not in (''read'',''read_admin'',''prepare'',''sent'',''report'',''confirm'',''review_image'',''unmatched'',''refund'',''open_qr'',''confirm_cancelled'',''close_unpaid'',''confirm_reviewed'')');
  if f=old_f then raise exception 'Payment action allowlist changed'; end if;
  old_f:=f;
  f:=replace(f,'staff_action:=p_action in (''read_admin'',''prepare'',''sent'',''confirm'',''review_image'',''unmatched'',''refund'',''confirm_cancelled'',''close_unpaid'')',
    'staff_action:=p_action in (''read_admin'',''prepare'',''sent'',''confirm'',''review_image'',''unmatched'',''refund'',''confirm_cancelled'',''close_unpaid'',''confirm_reviewed'')');
  if f=old_f then raise exception 'Staff action allowlist changed'; end if;
  old_f:=f;
  f:=replace(f,'staff_action:=p_action in','if p_action=''confirm_reviewed'' then ref:=upper(trim(split_part(p_reference,'':'',1))); end if;
 staff_action:=p_action in');
  if f=old_f then raise exception 'Payment reference parsing changed'; end if;
  old_f:=f;
  f:=replace(f,'onsite:=e.plan_ref=''x1139-bhilwara-20261226'';', 'onsite:=e.plan_ref=''x1139-bhilwara-20261226'';
 if p_action=''confirm_reviewed'' and not onsite then raise exception ''This action is only for BollyTech''; end if;');
  if f=old_f then raise exception 'Event scope changed'; end if;
  old_f:=f;
  f:=replace(f,'if p_action=''confirm'' and r.status','if p_action in (''confirm'',''confirm_reviewed'') and r.status');
  if f=old_f then raise exception 'Payment idempotency guard changed'; end if;
  old_f:=f;
  f:=replace(f,'p_action in (''confirm'',''unmatched'')','p_action in (''confirm'',''confirm_reviewed'',''unmatched'')');
  if f=old_f then raise exception 'Payment review window changed'; end if;
  old_f:=f;
  f:=replace(f,'elsif p_action=''confirm'' then','elsif p_action in (''confirm'',''confirm_reviewed'') then
       if p_action=''confirm_reviewed'' and (not onsite or split_part(p_reference,'':'',3)<>'''' or not exists(
         select 1 from private.seat_proof where request_id=r.id and unique_hash=split_part(p_reference,'':'',2))) then
         raise exception ''The reviewed screenshot changed. Reload and verify the current receipt.'';
       end if;
       if onsite and p_action=''confirm'' and exists(select 1 from private.bollytech_rejected_proofs where request_id=r.id) then
         raise exception ''Review the current screenshot again before confirming'';
       end if;');
  if f=old_f then raise exception 'Active payment confirmation changed'; end if;
  anchor:='if onsite and (intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id)) then';
  old_f:=f;
  f:=replace(f,anchor,'if onsite and (intent.reported_at is null or private.bollytech_proof_rejected(r.id) or not exists(select 1 from private.seat_proof where request_id=r.id)) then');
  if f=old_f then raise exception 'Active proof confirmation guard changed'; end if;
  old_f:=f;
  f:=replace(f,'elsif p_action=''unmatched'' then','elsif p_action=''unmatched'' then
       if onsite and private.bollytech_proof_rejected(r.id) then raise exception ''Wait for the corrected screenshot''; end if;');
  if f=old_f then raise exception 'Active unmatched action changed'; end if;
  old_f:=f;
  f:=replace(f,'when intent.unmatched_at is not null then ''unmatched''',
      'when onsite and private.bollytech_proof_rejected(r.id) then ''proof_rejected''
       when intent.unmatched_at is not null then ''unmatched''');
  if f=old_f then raise exception 'Payment state projection changed'; end if;
  old_f:=f;
  f:=replace(f,'when not (available or review_open) and r.paid_at is null then',
      'when onsite and private.bollytech_replacement_available(r.id) then null
       when not (available or review_open) and r.paid_at is null then');
  if f=old_f then raise exception 'Payment warnings changed'; end if;
  old_f:=f;
  f:=replace(f,'''reported_at'',intent.reported_at,''email'',case when staff_action then verified_email else null end)',
      '''reported_at'',intent.reported_at,''email'',case when staff_action then verified_email else null end,
      ''replacement_available'',onsite and private.bollytech_replacement_available(r.id),
      ''proof_token'',case when onsite and staff_action then (select unique_hash from private.seat_proof where request_id=r.id) end)');
  if f=old_f then raise exception 'Payment response changed'; end if;
  execute f;
end $patch$;
commit;

