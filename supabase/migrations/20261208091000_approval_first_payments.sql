-- Approval-first fixed-amount Razorpay Payment Links. Existing order payments remain valid.
alter table public.payments add column if not exists rzp_link_id text unique;
alter table public.payments add column if not exists link_approval_at timestamptz;

create or replace function public.payment_reserve_link(p_user uuid,p_ref text,p_request bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype; p public.payments%rowtype; amount_paise bigint; expiry timestamptz;
begin
 if not exists(select 1 from public.users where id=p_user and not is_banned) then raise exception 'Account not available'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_ref,0));
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true or c.starts_at is null then raise exception 'This event is not open'; end if;
 expiry:=least(c.booking_closes_at,c.starts_at-interval '1 hour');
 if now()>=expiry then raise exception 'Booking and payment close one hour before the event'; end if;
 if c.price_type='free' or c.price<=0 then raise exception 'This event is free'; end if;
 select * into r from public.plan_requests where id=p_request and user_id=p_user and plan_ref=p_ref for update;
 if not found or r.status<>'approved' or r.paid_at is not null or r.decided_at is null then raise exception 'Seat is not eligible for payment'; end if;
 amount_paise:=c.price::bigint*100*r.party_size;
 if amount_paise<=0 or amount_paise>2147483647 then raise exception 'Invalid event price'; end if;
 select * into p from public.payments where request_id=r.id and link_approval_at=r.decided_at
   and status in ('created','failed') order by id desc limit 1 for update;
 if found then
   if p.amount<>amount_paise or p.party_size<>r.party_size then raise exception 'An earlier payment link has a different amount. Contact support'; end if;
 else
   insert into public.payments(user_id,plan_ref,request_id,party_size,icebreaker,amount,rzp_order_id,link_approval_at)
   values(p_user,p_ref,r.id,r.party_size,r.icebreaker,amount_paise,'link_pending_'||gen_random_uuid()::text,r.decided_at) returning * into p;
 end if;
 return to_jsonb(p)||jsonb_build_object('expire_by',floor(extract(epoch from expiry))::bigint);
end $$;

create or replace function public.payment_attach_link(p_id bigint,p_link text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.payments%rowtype;
begin
 if p_link is null or p_link !~ '^plink_[A-Za-z0-9]+$' then raise exception 'Invalid payment link'; end if;
 select * into p from public.payments where id=p_id and link_approval_at is not null for update;
 if not found then raise exception 'Payment link not found'; end if;
 if p.rzp_link_id is not null and p.rzp_link_id<>p_link then raise exception 'Payment link already attached'; end if;
 update public.payments set rzp_link_id=p_link where id=p_id returning * into p;
 return to_jsonb(p);
end $$;

-- Keep the real Razorpay order id for legacy reports/refunds and settle atomically.
create or replace function public.payment_finalize_link(p_id bigint,p_link text,p_order text,p_payment text,p_amount integer,p_currency text,p_meta jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.payments%rowtype;
begin
 if p_order is null or p_order !~ '^order_[A-Za-z0-9]+$' then raise exception 'Invalid order'; end if;
 select * into p from public.payments where id=p_id and link_approval_at is not null;
 if not found then raise exception 'Payment link not found'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p.user_id::text||':'||p.plan_ref,0));
 perform public.payment_attach_link(p_id,p_link);
 select * into p from public.payments where id=p_id for update;
 if p.rzp_order_id not like 'link_pending_%' and p.rzp_order_id<>p_order then raise exception 'Order identity mismatch'; end if;
 update public.payments set rzp_order_id=p_order where id=p_id;
 return public.payment_finalize_capture(p_order,p_payment,p_amount,p_currency,p_meta);
end $$;
revoke all on function public.payment_reserve_link(uuid,text,bigint),public.payment_attach_link(bigint,text),public.payment_finalize_link(bigint,text,text,text,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.payment_reserve_link(uuid,text,bigint),public.payment_attach_link(bigint,text),public.payment_finalize_link(bigint,text,text,text,integer,text,jsonb) to service_role;

-- Prevent new legacy pre-approval checkouts even if an outdated client calls the RPC.
revoke execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) from service_role;

-- Refund dispatch runs in the authenticated edge function, without expanding access to private settings.
create or replace function public.payment_finalize_capture(p_order text,p_payment text,p_amount integer,p_currency text,p_meta jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.payments%rowtype; r public.plan_requests%rowtype; c public.custom_plans%rowtype;
 bad boolean:=false; why text; refund bigint; remaining integer;
begin
 select * into p from public.payments where rzp_order_id=p_order;
 if not found then raise exception 'Payment not found'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p.user_id::text||':'||p.plan_ref,0));
 select * into p from public.payments where id=p.id for update;
 if p_amount is null or p_payment is null or p_amount<>p.amount or p_currency<>'INR' or p_currency is null or p_payment !~ '^pay_[A-Za-z0-9]+$' then raise exception 'Payment details do not match'; end if;
 if p.rzp_payment_id is not null and p.rzp_payment_id<>p_payment then raise exception 'Payment identity mismatch'; end if;
 select * into r from public.plan_requests where user_id=p.user_id and plan_ref=p.plan_ref for update;
 if p.status in ('refunded','refund_pending','refund_failed','partially_refunded') then
   select id into refund from public.refunds where payment_id=p.id and status='processing' and sent_at is null order by id limit 1;
   return jsonb_build_object('payment_status',p.status,'request',null,'refund_id',refund);
 end if;
 if p.status='paid' and p.request_id is not null and r.id=p.request_id and r.paid_at is not null then
   return jsonb_build_object('payment_status',p.status,'request',to_jsonb(r));
 end if;
 select * into c from public.custom_plans where plan_ref=p.plan_ref;
 if not exists(select 1 from public.users where id=p.user_id and not is_banned) or c.starts_at is null or c.id is null or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true
   or now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then
   bad:=true; why:='Payment completed after booking closed';
 elsif r.id is not null and r.paid_at is not null and r.status<>'cancelled' then
   bad:=true; why:='Duplicate payment for an existing paid booking';
 elsif p.request_id is not null and (r.id is distinct from p.request_id or r.status<>'approved') then
   bad:=true; why:='Booking was cancelled or changed before payment completed';
 elsif p.link_approval_at is not null and (r.decided_at is distinct from p.link_approval_at or r.party_size<>p.party_size or c.price_type='free' or c.price::bigint*100*r.party_size<>p.amount) then
   bad:=true; why:='Approved booking or price changed before payment completed';
 elsif p.request_id is null and r.id is not null and r.status not in ('cancelled','pending','waitlisted') then
   bad:=true; why:='Booking changed before payment completed';
 end if;
 update public.payments set status='paid',rzp_payment_id=p_payment,paid_at=coalesce(paid_at,now()),
   method=left(p_meta->>'method',40),rzp_email=left(p_meta->>'email',200),rzp_contact=left(p_meta->>'contact',40),error_reason=null where id=p.id;
 if not bad then
   if r.id is null then
     insert into public.plan_requests(plan_ref,user_id,party_size,icebreaker,status,paid_at,paid_amount)
       values(p.plan_ref,p.user_id,p.party_size,p.icebreaker,'pending',now(),p.amount) returning * into r;
   else
     update public.plan_requests set party_size=p.party_size,icebreaker=p.icebreaker,
       status=case when status='cancelled' then 'pending' else status end,
       paid_at=now(),paid_amount=p.amount,refund_status=null where id=r.id returning * into r;
   end if;
   update public.payments set request_id=r.id where id=p.id;
   select * into r from public.plan_requests where id=r.id;
   if r.status in ('declined','cancelled') then bad:=true; why:='No seat could be confirmed'; end if;
 end if;
 if bad then
   update public.payments set status='refund_pending',error_reason=why where id=p.id;
   select p.amount-coalesce(sum(amount) filter(where status in ('pending_approval','processing','processed')),0)::int into remaining from public.refunds where payment_id=p.id;
   insert into public.refunds(payment_id,amount,reason,source,status,decided_at)
     select p.id,remaining,why,'auto','processing',now()
     where remaining>0 and not exists(select 1 from public.refunds where payment_id=p.id and status in ('processing','pending_approval','processed'))
     returning id into refund;
   return jsonb_build_object('payment_status','refund_pending','request',null,'refund_id',refund);
 end if;
 return jsonb_build_object('payment_status','paid','request',to_jsonb(r));
end $$;

-- Only the assigned active host may approve a pending request through this narrow RPC.
CREATE OR REPLACE FUNCTION private.plan_request_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare team boolean := auth.uid() is null or private.can_manage_plan(new.plan_ref)
  or coalesce(current_setting('meetra.queue', true), '') = '1'   -- the FIFO queue (private.rebalance_waitlist) moves requests
  or (coalesce(current_setting('meetra.host_approve', true), '') = '1' and tg_op = 'UPDATE'
      and private.is_plan_host(new.plan_ref) and old.status = 'pending' and new.status = 'approved')
  or (coalesce(current_setting('meetra.door', true), '') = '1' and tg_op = 'UPDATE' and private.is_plan_host(new.plan_ref)
      and old.status in ('approved', 'attended') and new.status in ('approved', 'attended'));
begin
  if not team then
    if tg_op = 'INSERT' then
      if new.status not in ('pending', 'waitlisted') or new.decided_at is not null then
        raise exception 'New requests must be pending or on the waiting list' using errcode = 'check_violation';
      end if;
    else
      if new.plan_ref <> old.plan_ref or new.user_id <> old.user_id or new.decided_at is distinct from old.decided_at then
        raise exception 'You can only cancel or re-send your own request' using errcode = 'insufficient_privilege';
      end if;
      if new.status <> old.status
         and not (new.status = 'cancelled'
                  or (old.status = 'cancelled' and new.status in ('pending', 'waitlisted'))) then
        raise exception 'Only the minglos team can approve or decline' using errcode = 'insufficient_privilege';
      end if;
      if old.status = 'attended' then
        raise exception 'This plan is already checked in' using errcode = 'insufficient_privilege';
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.plan_ref <> old.plan_ref then
    raise exception 'A request cannot move to another plan' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE' and new.status <> old.status and new.status in ('approved', 'declined', 'waitlisted') and team
     and not (old.status = 'attended' and new.status = 'approved') then
    new.decided_at := now();
  end if;
  return new;
end $function$;


create or replace function public.host_payment_requests(p_ref text)
returns table(request_id bigint,display_name text,status text,party_size smallint,paid_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not private.is_plan_host(p_ref) then raise exception 'Only the assigned host can view requests' using errcode='42501'; end if;
 return query select r.id,u.display_name,r.status,r.party_size,r.paid_at
 from public.plan_requests r join public.users u on u.id=r.user_id
 where r.plan_ref=p_ref and r.status in ('pending','approved','attended') and not u.is_banned
 order by r.created_at,r.id;
end $$;

-- Serialize seat approvals (admin or host) against the event capacity.
create or replace function private.approval_capacity()
returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer; occupied integer;
begin
 if new.status not in ('approved','attended') or (old.status in ('approved','attended') and new.party_size<=old.party_size) then return new; end if;
 select seats into cap from public.custom_plans where plan_ref=new.plan_ref for update;
 if not found then return new; end if;
 select coalesce(sum(party_size),0) into occupied from public.plan_requests
 where plan_ref=new.plan_ref and status in ('approved','attended') and id<>new.id;
 if occupied+new.party_size>cap then raise exception 'Not enough seats remaining'; end if;
 return new;
end $$;
drop trigger if exists plan_requests_approval_capacity on public.plan_requests;
create trigger plan_requests_approval_capacity before update of status,party_size on public.plan_requests
 for each row execute function private.approval_capacity();

create or replace function public.host_approve_request(p_ref text,p_request bigint)
returns void language plpgsql security definer set search_path='' as $$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype;
begin
 if not private.is_plan_host(p_ref) then raise exception 'Only the assigned host can approve requests' using errcode='42501'; end if;
 select * into r from public.plan_requests where id=p_request and plan_ref=p_ref for update;
 if not found or r.status<>'pending' or r.user_id=private.current_user_id() or not exists(select 1 from public.users where id=r.user_id and not is_banned) then raise exception 'Request is not eligible for approval'; end if;
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.deleted_at is not null or c.status<>'approved' or not c.is_active or c.starts_at is null or now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then raise exception 'Event is closed'; end if;
 perform set_config('meetra.host_approve','1',true);
 update public.plan_requests set status='approved' where id=r.id;
 perform set_config('meetra.host_approve','',true);
end $$;
revoke all on function public.host_payment_requests(text),public.host_approve_request(text,bigint) from public,anon;
grant execute on function public.host_payment_requests(text),public.host_approve_request(text,bigint) to authenticated;
