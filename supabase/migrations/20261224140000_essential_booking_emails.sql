-- Essential, branded booking updates only. No backfill of prior bookings.
-- Deploy the updated booking-email Edge Function BEFORE enabling this migration.
begin;
set local lock_timeout='5s';
alter table private.booking_email_outbox drop constraint booking_email_outbox_kind_check;
alter table private.booking_email_outbox add constraint booking_email_outbox_kind_check
 check(kind in ('requested','waitlisted','payment_pending','confirmed','declined','cancelled',
 'payment_review','payment_action','payment_reminder','refund_recorded','event_changed','event_cancelled'));

create function private.queue_essential_booking_email(p_request bigint,p_kind text) returns void
language plpgsql security definer set search_path='' as $$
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
end $$;
revoke all on function private.queue_essential_booking_email(bigint,text) from public,anon,authenticated;

create or replace function private.enqueue_booking_email() returns trigger
language plpgsql security definer set search_path='' as $$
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
   if new.paid_at is null and coalesce(price_info.price,1)>0 and coalesce(price_info.price_type,'reservation')<>'free' then kind:='payment_pending';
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
end $$;
revoke all on function private.enqueue_booking_email() from public,anon,authenticated;

create function private.enqueue_payment_review_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.plan_requests where id=new.request_id and status='approved' and paid_at is null) then return new; end if;
 if new.unmatched_at is not null and old.unmatched_at is null then
   perform private.queue_essential_booking_email(new.request_id,'payment_action');
 elsif new.reported_at is not null and old.reported_at is null and exists(select 1 from private.seat_proof where request_id=new.request_id) then
   perform private.queue_essential_booking_email(new.request_id,'payment_review');
 end if;
 return new;
end $$;
revoke all on function private.enqueue_payment_review_email() from public,anon,authenticated;
create trigger enqueue_payment_review_email after update of reported_at,unmatched_at on private.manual_seat_payment_intents
 for each row execute function private.enqueue_payment_review_email();

create function private.enqueue_refund_recorded_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.refund_status='refunded' and old.refund_status is distinct from new.refund_status then
   perform private.queue_essential_booking_email(new.id,'refund_recorded');
 end if;
 return new;
end $$;
revoke all on function private.enqueue_refund_recorded_email() from public,anon,authenticated;
create trigger enqueue_refund_recorded_email after update of refund_status on public.plan_requests
 for each row execute function private.enqueue_refund_recorded_email();

create function private.enqueue_material_event_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record; k text;
begin
 if old.status<>'approved' or old.deleted_at is not null or old.ends_at<=now() then return new; end if;
 if new.status='cancelled' or new.deleted_at is not null then k:='event_cancelled';
 elsif new.status='approved' and new.is_active and
   (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at or old.area is distinct from new.area) then k:='event_changed';
 else return new; end if;
 for r in select id from public.plan_requests where plan_ref=new.plan_ref and
   (case when k='event_cancelled' then status in ('pending','waitlisted','approved')
     else status='approved' and (paid_at is not null or new.price=0 or new.price_type='free') end)
 loop perform private.queue_essential_booking_email(r.id,k); end loop;
 return new;
end $$;
revoke all on function private.enqueue_material_event_email() from public,anon,authenticated;
create trigger enqueue_material_event_email after update of starts_at,ends_at,area,status,deleted_at on public.custom_plans
 for each row execute function private.enqueue_material_event_email();

create function private.enqueue_material_location_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record;
begin
 if old.address is not distinct from new.address and old.meeting_point is not distinct from new.meeting_point and old.maps_url is not distinct from new.maps_url then return new; end if;
 for r in select p.id from public.custom_plans e join public.plan_requests p on p.plan_ref=e.plan_ref
   where e.id=new.plan_id and e.status='approved' and e.is_active and e.deleted_at is null and e.starts_at>now()
   and p.status='approved' and (p.paid_at is not null or e.price=0 or e.price_type='free')
 loop perform private.queue_essential_booking_email(r.id,'event_changed'); end loop;
 return new;
end $$;
revoke all on function private.enqueue_material_location_email() from public,anon,authenticated;
create trigger enqueue_material_location_email after update of address,meeting_point,maps_url on public.event_locations
 for each row execute function private.enqueue_material_location_email();

-- Once per newly held BollyTech booking, after 30 minutes without proof.
-- No reminders for prior bookings, cancelled bookings, paid guests, or after cutoff.
create function private.enqueue_bollytech_payment_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare r record; n integer:=0;
begin
 if not pg_try_advisory_xact_lock(hashtext('plan:x1139-bhilwara-20261226')) then return 0; end if;
 for r in select p.id from public.plan_requests p
   join private.manual_seat_payment_intents i on i.request_id=p.id
   join public.custom_plans e on e.plan_ref=p.plan_ref
   where p.plan_ref='x1139-bhilwara-20261226' and p.status='approved' and p.paid_at is null and p.refund_status is null
     and i.hold_expires_at is not null and i.approval_at<=now()-interval '30 minutes'
     and i.approval_at>now()-interval '45 minutes' and i.reported_at is null
     and e.status='approved' and e.is_active and e.deleted_at is null and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
     and not exists(select 1 from private.seat_proof where request_id=p.id)
     and not exists(select 1 from private.manual_booking_receipts where request_id=p.id)
     and not exists(select 1 from public.payments pay where pay.request_id=p.id or (pay.user_id=p.user_id and pay.plan_ref=p.plan_ref))
     and not exists(select 1 from private.booking_email_outbox q where q.request_id=p.id and q.kind='payment_reminder')
   for update of p skip locked
 loop perform private.queue_essential_booking_email(r.id,'payment_reminder'); n:=n+1; end loop;
 return n;
end $$;
revoke all on function private.enqueue_bollytech_payment_reminders() from public,anon,authenticated;
select cron.schedule('minglos-bollytech-payment-reminder','* * * * *','select private.enqueue_bollytech_payment_reminders()');

-- Keep the legacy RPC during rollout. The new claimant supplies only current, verified details;
-- never include member identifiers or transaction references in email content.
create function public.claim_booking_emails_v2()
returns table(id text,token uuid,kind text,email text,title text,plan_ref text,party_size integer,starts_at timestamptz,amount integer,refund_amount integer,expired boolean)
language sql security definer set search_path='' as $$
 with ready as (
 select q.id,private.clean_email(a.email) as email,r.plan_ref,
   r.status is distinct from q.booking_status
     or (q.kind in ('payment_pending','payment_review','payment_action','payment_reminder') and (r.paid_at is not null or r.status<>'approved'))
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
$$;
revoke all on function public.claim_booking_emails_v2() from public,anon,authenticated;
grant execute on function public.claim_booking_emails_v2() to service_role;

-- Keep only one scheduled event reminder (24h). 2h mail already in flight may finish.
do $$
declare original text; updated text;
begin
 original:=pg_get_functiondef('public.claim_event_reminder_emails()'::regprocedure);
 updated:=replace(original,'cross join (values (24),(2)) h(hours)','cross join (values (24)) h(hours)');
 if original=updated then raise exception 'Unexpected reminder claimant definition'; end if;
 execute updated;
end $$;
commit;
