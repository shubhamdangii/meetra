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
