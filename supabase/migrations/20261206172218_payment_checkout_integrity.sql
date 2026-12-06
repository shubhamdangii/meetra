-- Service-only payment operations. All order amounts come from the event row.
-- Reserve a durable payment before contacting Razorpay. Receipt mt_<id> is reused.
set local lock_timeout = '5s';
create or replace function public.payment_reserve_checkout(p_user uuid, p_ref text, p_request bigint default null, p_party integer default 1, p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype; p public.payments%rowtype; amount_paise bigint;
begin
 if p_party is null or p_party not between 1 and 2 then raise exception 'Select one or two participants'; end if;
 if not exists(select 1 from public.users where id=p_user and not is_banned) then raise exception 'Account not available'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_ref,0));
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true then raise exception 'This event is not open'; end if;
 if c.starts_at is null then raise exception 'Event time not available'; end if;
 if now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then raise exception 'Booking and payment close one hour before the event'; end if;
 if c.price_type='free' or c.price<=0 then raise exception 'This event is free'; end if;
 select * into r from public.plan_requests where user_id=p_user and plan_ref=p_ref;
 if p_request is not null then
   if r.id is distinct from p_request or r.status<>'approved' or r.paid_at is not null then raise exception 'Seat is not eligible for payment'; end if;
   p_party:=r.party_size;
 elsif r.id is not null and r.status<>'cancelled' then raise exception 'You already requested this event'; end if;
 amount_paise:=c.price::bigint*100*p_party;
 if amount_paise<=0 or amount_paise>2147483647 then raise exception 'Invalid event price'; end if;
 select * into p from public.payments where user_id=p_user and plan_ref=p_ref
   and (status in ('created','failed') or (status='paid' and request_id is null)) order by id desc limit 1 for update;
 if found then
   if p.amount<>amount_paise or p.party_size<>p_party or p.request_id is distinct from p_request then
     raise exception 'An earlier checkout is still open. Use its original participant selection or contact support';
   end if;
   return to_jsonb(p);
 end if;
 insert into public.payments(user_id,plan_ref,request_id,party_size,icebreaker,amount,rzp_order_id)
 values(p_user,p_ref,p_request,p_party,left(p_ice,300),amount_paise,'pending_'||gen_random_uuid()::text) returning * into p;
 return to_jsonb(p);
end $$;

create or replace function public.payment_attach_order(p_id bigint,p_user uuid,p_order text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.payments%rowtype;
begin
 if p_order !~ '^order_[A-Za-z0-9]+$' then raise exception 'Invalid order'; end if;
 select * into p from public.payments where id=p_id and user_id=p_user for update;
 if not found then raise exception 'Payment not found'; end if;
 if p.rzp_order_id not like 'pending_%' and p.rzp_order_id<>p_order then raise exception 'Order already attached'; end if;
 update public.payments set rzp_order_id=p_order where id=p_id returning * into p;
 return to_jsonb(p);
end $$;

-- Both signed callbacks and signed webhooks call this after provider verification.
-- Booking and payment commit together. A repeated capture never reopens a cancelled seat.
create or replace function public.payment_finalize_capture(p_order text,p_payment text,p_amount integer,p_currency text,p_meta jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.payments%rowtype; r public.plan_requests%rowtype; c public.custom_plans%rowtype;
 bad boolean:=false; why text; refund bigint; url text; secret text;
begin
 select * into p from public.payments where rzp_order_id=p_order;
 if not found then raise exception 'Payment not found'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p.user_id::text||':'||p.plan_ref,0));
 select * into p from public.payments where id=p.id for update;
 if p_amount is null or p_payment is null or p_amount<>p.amount or p_currency<>'INR' or p_currency is null or p_payment !~ '^pay_[A-Za-z0-9]+$' then raise exception 'Payment details do not match'; end if;
 if p.rzp_payment_id is not null and p.rzp_payment_id<>p_payment then raise exception 'Payment identity mismatch'; end if;
 select * into r from public.plan_requests where user_id=p.user_id and plan_ref=p.plan_ref for update;
 if p.status in ('refunded','refund_pending','refund_failed','partially_refunded') then
   return jsonb_build_object('payment_status',p.status,'request',null);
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
   insert into public.refunds(payment_id,amount,reason,source,status,decided_at)
     select p.id,private.refundable(p.id),why,'auto','processing',now()
     where private.refundable(p.id)>0 and not exists(select 1 from public.refunds where payment_id=p.id and status in ('processing','pending_approval','processed'))
     returning id into refund;
   select value into url from private.app_settings where key='pay_refund_url';
   select value into secret from private.app_settings where key='admin_push_secret';
   if refund is not null and url is not null and secret is not null then
     perform net.http_post(url:=url,body:=jsonb_build_object('refund_id',refund),headers:=jsonb_build_object('content-type','application/json','x-push-secret',secret),timeout_milliseconds:=8000);
   end if;
   return jsonb_build_object('payment_status','refund_pending','request',null);
 end if;
 return jsonb_build_object('payment_status','paid','request',to_jsonb(r));
end $$;
revoke all on function public.payment_reserve_checkout(uuid,text,bigint,integer,text),public.payment_attach_order(bigint,uuid,text),public.payment_finalize_capture(text,text,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text),public.payment_attach_order(bigint,uuid,text),public.payment_finalize_capture(text,text,integer,text,jsonb) to service_role;

-- Keep existing API signatures and permissions. Clamp new requests at the server.
do $$ declare def text;
begin
 select pg_get_functiondef('private.plan_request_open()'::regprocedure) into def;
 def:=replace(def,'now() >= c.booking_closes_at','now() >= least(c.booking_closes_at, c.starts_at - interval ''1 hour'')');
 execute def;
 select pg_get_functiondef('private.plan_price(text)'::regprocedure) into def;
 def:=replace(replace(def,'now() < c.booking_closes_at','now() < least(c.booking_closes_at, c.starts_at - interval ''1 hour'')'),'now() >= c.booking_closes_at','now() >= least(c.booking_closes_at, c.starts_at - interval ''1 hour'')');
 execute def;
end $$;
