-- Only new complimentary QR requests require manual review. Existing records and paid flow stay intact.
begin;
set local lock_timeout='5s';
CREATE OR REPLACE FUNCTION private.instant_seat()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare prev text:=current_setting('meetra.queue',true); c public.custom_plans;
begin
 if new.is_complimentary then return new; end if;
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
end $function$;
create or replace function private.guard_complimentary_marker() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.is_complimentary is distinct from new.is_complimentary then raise exception 'Complimentary admission cannot be changed on an existing booking'; end if;
 if old.is_complimentary and (old.user_id is distinct from new.user_id or old.plan_ref is distinct from new.plan_ref) then raise exception 'Complimentary admission cannot be transferred'; end if;
 if old.is_complimentary and new.status in ('approved','attended') and old.status not in ('approved','attended') then
  if new.status <> 'approved' or auth.uid() is null or not coalesce(private.can_manage_plan(old.plan_ref) or private.is_plan_host(old.plan_ref),false) then
   raise exception 'Only the assigned host or event admin may approve a creator invitation' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
create or replace function public.claim_bollytech_invitation(p_token uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare who uuid:=private.current_user_id(); c private.bollytech_complimentary_campaign; e public.custom_plans; existing public.plan_requests; new_id bigint;
begin
 if auth.uid() is null or who is null or not exists(select 1 from auth.users a where a.id=auth.uid() and a.email_confirmed_at is not null) then raise exception 'Sign in with a verified account first' using errcode='42501'; end if;
 select * into c from private.bollytech_complimentary_campaign where token=p_token;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 perform private.lock_event_seats(c.plan_ref,true);
 select * into c from private.bollytech_complimentary_campaign where token=p_token for update;
 if not found then raise exception 'Invitation not available' using errcode='42501'; end if;
 select * into existing from public.plan_requests where plan_ref=c.plan_ref and user_id=who and is_complimentary;
 if found then
   if existing.status in ('pending','waitlisted','approved','attended') then return existing.id; end if;
   raise exception 'This complimentary invitation was already used';
 end if;
 select * into e from public.custom_plans where plan_ref=c.plan_ref for share;
 if not found or not c.enabled or not coalesce(private.event_ready(e),false) or e.status<>'approved' or not e.is_active or e.deleted_at is not null or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then raise exception 'This invitation is closed'; end if;
 if (select count(*) from public.plan_requests r where r.plan_ref=c.plan_ref and r.is_complimentary)>=c.claim_limit then raise exception 'Complimentary invitations are full'; end if;
 if private.confirmed_event_seats(c.plan_ref)>=e.seats or exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.status='waitlisted' and r.auto_closed_at is null) then raise exception 'No invitation seat is currently available'; end if;
 if exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and r.user_id=who and r.status not in ('cancelled','declined')) then raise exception 'You already have a booking; manage it from Your Plans'; end if;
 insert into public.plan_requests(plan_ref,user_id,party_size,bollytech_pass_size,is_complimentary,status)
 values(c.plan_ref,who,1,1,true,'pending') returning id into new_id;
 if not exists(select 1 from public.plan_requests where id=new_id and status in ('pending','waitlisted')) then raise exception 'Your invitation request could not be submitted. Please try again later'; end if;
 return new_id;
end $$;
commit;
