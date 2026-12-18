-- Phase 3: transactional notification outbox. No deliveries or schedules are enabled.
create table private.wa_notification_consent (
 member_id uuid primary key references public.users(id) on delete cascade,
 opted_in boolean not null default false, changed_at timestamptz not null default now()
);
create table private.wa_notification_outbox (
 id bigint generated always as identity primary key,
 member_id uuid not null references public.users(id) on delete cascade,
 dedupe_key text not null unique,
 kind text not null check (kind in ('booking','payment','event_changed','event_cancelled','event_reminder','profile_reminder')),
 payload jsonb not null, created_at timestamptz not null default now(),
 state text not null default 'queued' check (state in ('queued','suppressed','sent','failed'))
);
revoke all on private.wa_notification_consent,private.wa_notification_outbox from public,anon,authenticated;
create index wa_outbox_state on private.wa_notification_outbox(state,created_at);
create function public.wa_notification_preference(p_opt_in boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id();
begin
 if uid is null or p_opt_in is null then raise exception 'Login required'; end if;
 insert into private.wa_notification_consent(member_id,opted_in) values(uid,p_opt_in)
 on conflict(member_id) do update set opted_in=excluded.opted_in,changed_at=now();
 if not p_opt_in then update private.wa_notification_outbox set state='suppressed' where member_id=uid and state='queued'; end if;
 return p_opt_in;
end $$;
revoke all on function public.wa_notification_preference(boolean) from public,anon;
grant execute on function public.wa_notification_preference(boolean) to authenticated;

create function private.wa_notification_eligible(p_uid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.wa_notification_consent c
 join public.users u on u.id=c.member_id
 join public.user_private p on p.user_id=u.id
 join auth.users a on a.id=u.auth_id
 where c.member_id=p_uid and c.opted_in and not u.is_banned
 and a.phone_confirmed_at is not null and p.phone_verified_at is not null
 and p.whatsapp_ok and p.phone='+'||ltrim(a.phone,'+'))
$$;
create function private.wa_enqueue(p_uid uuid,p_key text,p_kind text,p_payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if private.wa_notification_eligible(p_uid) then
  insert into private.wa_notification_outbox(member_id,dedupe_key,kind,payload)
  values(p_uid,p_key,p_kind,p_payload) on conflict(dedupe_key) do nothing;
 end if;
end $$;

create function private.wa_booking_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.status is not distinct from old.status then return new; end if;
 end if;
 perform private.wa_enqueue(new.user_id,'booking:'||new.id||':'||new.status||':'||new.updated_at::text,'booking',
 jsonb_build_object('ref',new.plan_ref,'status',new.status,'party',new.party_size));
 return new;
end $$;
create trigger wa_booking_event after insert or update of status on public.plan_requests
for each row execute function private.wa_booking_event();

create function private.wa_payment_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status is not distinct from old.status or new.status not in ('paid','refund_pending','refunded','partially_refunded','refund_failed') then return new; end if;
 perform private.wa_enqueue(new.user_id,'payment:'||new.id||':'||new.status||':'||new.refunded_amount::text,'payment',
 jsonb_build_object('ref',new.plan_ref,'status',new.status));
 return new;
end $$;
create trigger wa_payment_event after update of status on public.payments
for each row execute function private.wa_payment_event();

create function private.wa_event_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record; kind text;
begin
 if old.status='approved' and new.status='cancelled' then kind:='event_cancelled';
 elsif new.status='approved' and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at or new.area is distinct from old.area) then kind:='event_changed';
 else return new; end if;
 for r in select distinct user_id from public.plan_requests where plan_ref=new.plan_ref and status in ('pending','approved','waitlisted') loop
  perform private.wa_enqueue(r.user_id,'event:'||new.id||':'||new.updated_at::text||':'||r.user_id::text,kind,
    jsonb_build_object('ref',new.plan_ref));
 end loop;
 return new;
end $$;
create trigger wa_event_change after update of status,starts_at,ends_at,area on public.custom_plans
for each row execute function private.wa_event_change();

-- Manually invoke in staging only; one reminder per booking/start time and one per incomplete profile.
create function public.wa_queue_due_reminders()
returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 for r in select b.id,b.user_id,b.plan_ref,e.starts_at from public.plan_requests b join public.custom_plans e on e.plan_ref=b.plan_ref
 where b.status='approved' and e.status='approved' and e.deleted_at is null and e.is_active
 and e.starts_at>now() and e.starts_at<=now()+interval '24 hours'
 and (e.price_type='free' or e.price<=0 or b.paid_at is not null)
 and private.wa_notification_eligible(b.user_id)
 and not exists(select 1 from private.wa_notification_outbox q where q.dedupe_key='reminder:'||b.id||':'||e.starts_at::text)
 order by e.starts_at limit 200 loop
  perform private.wa_enqueue(r.user_id,'reminder:'||r.id||':'||r.starts_at::text,'event_reminder',jsonb_build_object('ref',r.plan_ref));
 end loop;
 for r in select id from public.users where profile_completed_at is null and created_at<now()-interval '1 day'
 and private.wa_notification_eligible(id)
 and not exists(select 1 from private.wa_notification_outbox q where q.dedupe_key='profile:'||users.id::text)
 order by created_at limit 200 loop
  perform private.wa_enqueue(r.id,'profile:'||r.id::text,'profile_reminder','{}'::jsonb);
 end loop;
end $$;
revoke all on function private.wa_notification_eligible(uuid),private.wa_enqueue(uuid,text,text,jsonb),private.wa_booking_event(),private.wa_payment_event(),private.wa_event_change(),public.wa_queue_due_reminders() from public,anon,authenticated;
grant execute on function public.wa_queue_due_reminders() to service_role;

-- Only a redacted queue preview; no phone, token or provider call.
create function public.wa_notification_preview()
returns table(kind text,queued bigint) language sql stable security definer set search_path='' as $$
 select q.kind,count(*) from private.wa_notification_outbox q
 where q.state='queued' and private.wa_notification_eligible(q.member_id) group by q.kind
$$;
revoke all on function public.wa_notification_preview() from public,anon,authenticated;
grant execute on function public.wa_notification_preview() to service_role;
