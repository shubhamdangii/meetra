-- Transactional WhatsApp updates: opt-in by an inbound message from the actual
-- WhatsApp number. Entirely independent of email, push, login and booking rules.
-- No historical backfill; disabled unless explicitly configured.
begin;

create table private.booking_whatsapp_subscriptions (
  user_id uuid primary key references public.users(id) on delete cascade,
  phone text not null unique check (phone ~ '^[1-9][0-9]{7,14}$'),
  subscription_id uuid not null default gen_random_uuid(),
  consented_at timestamptz not null default now()
);
create table private.booking_whatsapp_challenges (
  user_id uuid primary key references public.users(id) on delete cascade,
  code uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '15 minutes')
);
create table private.booking_whatsapp_outbox (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.plan_requests(id) on delete cascade,
  subscription_id uuid not null,
  kind text not null check(kind in ('requested','waitlisted','payment_pending','confirmed_free','payment_confirmed','declined','cancelled','refund_processed')),
  booking_status text,
  refund_id bigint unique references public.refunds(id) on delete cascade,
  amount integer,
  state text not null default 'pending' check(state in ('pending','sending','accepted','delivered','read','skipped','failed','uncertain')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  claim_token uuid,
  provider_message_id text unique,
  outcome text
);
-- Receipts can arrive before the HTTP response is saved. Keep only opaque
-- provider IDs/status, never the webhook body or recipient.
create table private.booking_whatsapp_receipts (
  message_id text primary key,
  state text not null check(state in ('delivered','read','failed')),
  received_at timestamptz not null default now()
);
alter table private.booking_whatsapp_receipts enable row level security;
revoke all on private.booking_whatsapp_receipts from public,anon,authenticated;
alter table private.booking_whatsapp_subscriptions enable row level security;
alter table private.booking_whatsapp_challenges enable row level security;
alter table private.booking_whatsapp_outbox enable row level security;
revoke all on private.booking_whatsapp_subscriptions, private.booking_whatsapp_challenges, private.booking_whatsapp_outbox from public, anon, authenticated;
create index booking_whatsapp_pending on private.booking_whatsapp_outbox(next_attempt_at,id) where state='pending';
create index booking_whatsapp_request on private.booking_whatsapp_outbox(request_id,id);

create function private.booking_whatsapp_enabled()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.app_settings where key='booking_whatsapp_enabled' and value='true')
    and exists(select 1 from private.app_settings where key='booking_whatsapp_display_number' and value ~ '^[1-9][0-9]{7,14}$')
$$;

-- Neither the complete phone number nor the private settings are exposed.
create function public.my_booking_whatsapp()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('available',private.booking_whatsapp_enabled(),
    'connected',s.user_id is not null,
    'last4',right(s.phone,4),
    'pending',exists(select 1 from private.booking_whatsapp_challenges c where c.user_id=private.current_user_id() and c.expires_at>now()))
  from (select private.current_user_id() as id) m
  left join private.booking_whatsapp_subscriptions s on s.user_id=m.id
  where m.id is not null
$$;

create function public.start_booking_whatsapp()
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid := private.current_user_id(); challenge private.booking_whatsapp_challenges%rowtype; sender text;
begin
  if me is null then raise exception 'Log in first' using errcode='42501'; end if;
  if not private.booking_whatsapp_enabled() then raise exception 'WhatsApp updates are not available yet'; end if;
  select value into sender from private.app_settings where key='booking_whatsapp_display_number';
  -- Reuse a still-valid challenge, preventing repeated clicks from rotating it.
  insert into private.booking_whatsapp_challenges as c(user_id) values(me)
    on conflict(user_id) do update set code=case when c.expires_at<=now() then gen_random_uuid() else c.code end,
      created_at=case when c.expires_at<=now() then now() else c.created_at end,
      expires_at=case when c.expires_at<=now() then now()+interval '15 minutes' else c.expires_at end
    returning * into challenge;
  return jsonb_build_object('sender',sender,'code',challenge.code,'expires_at',challenge.expires_at);
end
$$;

create function public.stop_booking_whatsapp()
returns void language plpgsql security definer set search_path='' as $$
declare me uuid := private.current_user_id();
begin
  if me is null then raise exception 'Log in first' using errcode='42501'; end if;
  delete from private.booking_whatsapp_challenges where user_id=me;
  delete from private.booking_whatsapp_subscriptions where user_id=me;
end
$$;

-- Only the signed Meta webhook uses these RPCs. The sender, not a browser
-- field, proves control of the destination. A number cannot silently transfer
-- between members. STOP releases it; reconnecting creates new consent.
create function public.accept_booking_whatsapp(p_code uuid,p_phone text,p_received_at timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
declare me uuid;
begin
  if not private.booking_whatsapp_enabled() or p_phone is null or p_phone !~ '^[1-9][0-9]{7,14}$' then return false; end if;
  select c.user_id into me from private.booking_whatsapp_challenges c join public.users u on u.id=c.user_id
    where c.code=p_code and c.expires_at>now() and p_received_at>=c.created_at-interval '1 second' and p_received_at<=c.expires_at and not u.is_banned and u.auth_id is not null for update of c;
  if me is null then return false; end if;
  begin
    insert into private.booking_whatsapp_subscriptions as s(user_id,phone) values(me,p_phone)
      on conflict(user_id) do update set phone=excluded.phone, subscription_id=gen_random_uuid(),consented_at=now();
  exception when unique_violation then return false;
  end;
  delete from private.booking_whatsapp_challenges where user_id=me;
  return true;
end
$$;

create function public.stop_booking_whatsapp_from_phone(p_phone text,p_received_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
  delete from private.booking_whatsapp_challenges c using private.booking_whatsapp_subscriptions s
    where c.user_id=s.user_id and s.phone=p_phone and s.consented_at<=p_received_at+interval '1 second';
  delete from private.booking_whatsapp_subscriptions where phone=p_phone and consented_at<=p_received_at+interval '1 second';
end
$$;

create function private.enqueue_booking_whatsapp()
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
    where request_id=new.id and state='pending' and refund_id is null;
  insert into private.booking_whatsapp_outbox(request_id,subscription_id,kind,booking_status,amount)
    values(new.id,sid,k,new.status,case when k='payment_confirmed' then new.paid_amount end);
  return new;
end
$$;
create trigger plan_requests_enqueue_booking_whatsapp after insert or update of status,paid_at on public.plan_requests
for each row execute function private.enqueue_booking_whatsapp();

-- Only actual processed refunds produce receipts, not a payment provider's
-- initial acceptance or a refund request. Partial refunds have their own id.
create function private.enqueue_refund_whatsapp()
returns trigger language plpgsql security definer set search_path='' as $$
declare r record;
begin
  if new.status<>'processed' or not private.booking_whatsapp_enabled() then return new; end if;
  if tg_op='UPDATE' and old.status='processed' then return new; end if;
  select pr.id,s.subscription_id into r from public.payments p
    join public.plan_requests pr on pr.id=p.request_id and pr.user_id=p.user_id
    join private.booking_whatsapp_subscriptions s on s.user_id=pr.user_id
    where p.id=new.payment_id;
  if found then
    insert into private.booking_whatsapp_outbox(request_id,subscription_id,kind,refund_id,amount)
    values(r.id,r.subscription_id,'refund_processed',new.id,new.amount) on conflict(refund_id) do nothing;
  end if;
  return new;
end
$$;
create trigger refunds_enqueue_booking_whatsapp after insert or update of status on public.refunds
for each row execute function private.enqueue_refund_whatsapp();

-- Atomically claim, skipping stale states and changed/revoked consent. The
-- queue itself has no phone numbers. Only service-role can obtain recipients.
create function public.claim_booking_whatsapp()
returns table(id text,token uuid,kind text,phone text,title text,event_date text,reference text,amount int)
language sql security definer set search_path='' as $$
  with ready as (
    select q.id, s.phone, r.plan_ref, r.id as rid, c.starts_at,
      (s.user_id is null or u.is_banned or u.auth_id is null
       or case when q.refund_id is not null then not exists(select 1 from public.refunds rf where rf.id=q.refund_id and rf.status='processed')
         else r.status is distinct from q.booking_status
           or (q.kind='payment_pending' and r.paid_at is not null)
           or (q.kind='payment_confirmed' and (r.paid_at is null or r.paid_amount is distinct from q.amount))
           or exists(select 1 from private.booking_whatsapp_outbox n where n.request_id=q.request_id and n.id>q.id and n.refund_id is null)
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
    'MG-'||c.rid::text,c.amount
  from claimed c where c.state='sending'
$$;

-- Recheck immediately before every network send, including queued requests
-- whose owner withdrew consent after the worker acquired the job.
create function public.booking_whatsapp_can_send(p_id bigint,p_token uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.booking_whatsapp_enabled() and exists(
    select 1 from private.booking_whatsapp_outbox q
    join public.plan_requests r on r.id=q.request_id
    join public.users u on u.id=r.user_id and not u.is_banned and u.auth_id is not null
    join private.booking_whatsapp_subscriptions s on s.user_id=u.id and s.subscription_id=q.subscription_id
    where q.id=p_id and q.claim_token=p_token and q.state='sending'
      and (case when q.refund_id is not null then exists(select 1 from public.refunds f where f.id=q.refund_id and f.status='processed')
        else r.status=q.booking_status and (q.kind<>'payment_pending' or r.paid_at is null)
          and (q.kind<>'payment_confirmed' or (r.paid_at is not null and r.paid_amount=q.amount))
          and not exists(select 1 from private.booking_whatsapp_outbox n where n.request_id=q.request_id and n.id>q.id and n.refund_id is null) end)
  )
$$;

create function public.finish_booking_whatsapp(p_id bigint,p_token uuid,p_outcome text,p_message_id text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','rate_limited','rejected','ambiguous','skipped','unconfigured') then raise exception 'Invalid outcome'; end if;
  if p_outcome='accepted' and nullif(p_message_id,'') is null then raise exception 'Missing provider message id'; end if;
  if p_outcome='accepted' then perform pg_advisory_xact_lock(hashtextextended(p_message_id,0)); end if;
  update private.booking_whatsapp_outbox q set
    state=case when p_outcome='accepted' then coalesce((select state from private.booking_whatsapp_receipts where message_id=p_message_id),'accepted') when p_outcome='ambiguous' then 'uncertain'
      when p_outcome='skipped' then 'skipped' when p_outcome='rate_limited' and attempts<5 then 'pending'
      when p_outcome='unconfigured' then 'pending' else 'failed' end,
    provider_message_id=case when p_outcome='accepted' then p_message_id end,
    outcome=p_outcome,claim_token=null,
    attempts=case when p_outcome='unconfigured' then greatest(0,attempts-1) else attempts end,
    next_attempt_at=now()+case when p_outcome='unconfigured' then interval '15 minutes' else interval '2 minutes'*(2^greatest(0,attempts-1)) end
  where q.id=p_id and q.claim_token=p_token and q.state='sending';
  return found;
end
$$;

create function public.record_booking_whatsapp_receipt(p_message_id text,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_message_id is null or length(p_message_id)>512 or p_status not in ('read','delivered','failed') then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_message_id,0));
  insert into private.booking_whatsapp_receipts as r(message_id,state)
    values(p_message_id,p_status) on conflict(message_id) do update set
      state=case when r.state='read' or excluded.state='read' then 'read'
        when r.state='delivered' or excluded.state='delivered' then 'delivered' else 'failed' end;
  update private.booking_whatsapp_outbox q set state=r.state
    from private.booking_whatsapp_receipts r where q.provider_message_id=p_message_id and r.message_id=p_message_id
      and q.state in ('accepted','delivered','read','failed');
end
$$;

create function private.dispatch_booking_whatsapp()
returns void language plpgsql security definer set search_path='' as $$
declare endpoint text; hook_secret text;
begin
  update private.booking_whatsapp_outbox set state='uncertain',outcome='claim_expired',claim_token=null where state='sending' and claimed_at<now()-interval '10 minutes';
  update private.booking_whatsapp_outbox set state='skipped',outcome='expired' where state='pending' and created_at<=now()-interval '1 day';
  delete from private.booking_whatsapp_challenges where expires_at<=now();
  delete from private.booking_whatsapp_outbox where created_at<now()-interval '30 days';
  delete from private.booking_whatsapp_receipts where received_at<now()-interval '30 days';
  if not private.booking_whatsapp_enabled() or not exists(select 1 from private.booking_whatsapp_outbox where state='pending' and next_attempt_at<=now()) then return; end if;
  select value into endpoint from private.app_settings where key='booking_whatsapp_worker_url';
  select value into hook_secret from private.app_settings where key='booking_whatsapp_hook_secret';
  if nullif(endpoint,'') is null or nullif(hook_secret,'') is null then return; end if;
  perform net.http_post(url:=endpoint,body:='{}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','X-Booking-WhatsApp-Secret',hook_secret),timeout_milliseconds:=25000);
end
$$;

revoke all on function private.booking_whatsapp_enabled(),private.enqueue_booking_whatsapp(),private.enqueue_refund_whatsapp(),private.dispatch_booking_whatsapp() from public,anon,authenticated;
revoke all on function public.my_booking_whatsapp(),public.start_booking_whatsapp(),public.stop_booking_whatsapp() from public,anon;
grant execute on function public.my_booking_whatsapp(),public.start_booking_whatsapp(),public.stop_booking_whatsapp() to authenticated;
revoke all on function public.accept_booking_whatsapp(uuid,text,timestamptz), public.stop_booking_whatsapp_from_phone(text,timestamptz),
 public.claim_booking_whatsapp(),public.booking_whatsapp_can_send(bigint,uuid),public.finish_booking_whatsapp(bigint,uuid,text,text),
 public.record_booking_whatsapp_receipt(text,text) from public,anon,authenticated;
grant execute on function public.accept_booking_whatsapp(uuid,text,timestamptz),public.stop_booking_whatsapp_from_phone(text,timestamptz),
 public.claim_booking_whatsapp(),public.booking_whatsapp_can_send(bigint,uuid),public.finish_booking_whatsapp(bigint,uuid,text,text),
 public.record_booking_whatsapp_receipt(text,text) to service_role;

select cron.schedule('minglos-booking-whatsapp','* * * * *','select private.dispatch_booking_whatsapp()');
commit;
