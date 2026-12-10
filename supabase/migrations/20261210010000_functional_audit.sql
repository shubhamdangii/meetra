-- Functional audit: additive safeguards, no destructive backfill.
set local lock_timeout = '5s';
create or replace function public.my_event_location(p_plan_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.custom_plans; l public.event_locations; ok boolean := false;
begin
  select * into c from public.custom_plans where plan_ref = p_plan_ref and deleted_at is null;
  if not found then return null; end if;
  select * into l from public.event_locations where plan_id = c.id;
  if l.maps_url is null and l.address is null and l.meeting_point is null then return jsonb_build_object('maps_url', null, 'address', null, 'allowed', false); end if;
  if private.can_manage_plan(p_plan_ref) or private.is_plan_host(p_plan_ref) then ok := true;
  else
    -- Morning events (before 10 IST) release at 8 pm the previous evening,
    -- otherwise two hours before the event. Never release with no start time.
    if c.starts_at is null or now() < (case
      when (c.starts_at at time zone 'Asia/Kolkata')::time < time '10:00'
      then ((c.starts_at at time zone 'Asia/Kolkata')::date - 1 + time '20:00') at time zone 'Asia/Kolkata'
      else c.starts_at - interval '2 hours' end) then
      return jsonb_build_object('maps_url', null, 'address', null, 'allowed', false);
    end if;
    select true into ok from public.plan_requests pr
    where pr.plan_ref = p_plan_ref and pr.user_id = private.current_user_id()
      and pr.status in ('approved', 'attended')
      and (pr.paid_at is not null or c.price_type = 'free' or coalesce(c.price, 0) = 0)
    limit 1;
  end if;
  if not coalesce(ok, false) then return jsonb_build_object('maps_url', null, 'address', null, 'allowed', false, 'has_address', l.address is not null); end if;
  return jsonb_build_object('maps_url', l.maps_url, 'address', l.address, 'meeting_point', l.meeting_point, 'allowed', true);
end $$;

create or replace function public.event_meeting_info(p_plan_ref text)
returns table (landmark text, meeting_point text, has_pin boolean)
language sql stable security definer set search_path = '' as $$
  select l.landmark, null::text, (l.maps_url is not null or l.address is not null)
  from public.custom_plans c join public.event_locations l on l.plan_id = c.id
  where c.plan_ref = p_plan_ref and c.deleted_at is null and c.status = 'approved'
$$;
revoke all on function public.event_meeting_info(text) from public;
grant execute on function public.event_meeting_info(text) to anon, authenticated;

-- Do not modify or revoke existing confirmed seats.
create or replace function private.audit_host_before_approval()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from new.status)
      and exists (select 1 from public.custom_plans c where c.plan_ref = new.plan_ref
        and c.deleted_at is null and c.starts_at > now()
        and not exists (select 1 from public.host_profiles h where h.id=c.host_id
          and h.status='active' and h.deleted_at is null)) then
    raise exception 'Assign an active host before confirming a seat' using errcode='check_violation';
  end if;
  return new;
end $$;
revoke all on function private.audit_host_before_approval() from public, anon, authenticated;
drop trigger if exists audit_host_before_approval on public.plan_requests;
create trigger audit_host_before_approval before insert or update of status on public.plan_requests
for each row execute function private.audit_host_before_approval();

-- Protect the original quoted price while an existing live request holds a seat.
-- Existing paid_amount stays untouched; no historical amount is rewritten.
create or replace function private.audit_price_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (old.price is distinct from new.price or old.price_type is distinct from new.price_type)
    and old.status='approved' and old.ends_at>now()
    and exists (select 1 from public.plan_requests r where r.plan_ref=old.plan_ref
      and r.status in ('pending','approved','waitlisted','attended')) then
    raise exception 'Price cannot change while active bookings exist; contact support to reconcile the bookings first' using errcode='check_violation';
  end if;
  return new;
end $$;
revoke all on function private.audit_price_guard() from public, anon, authenticated;
drop trigger if exists audit_price_guard on public.custom_plans;
create trigger audit_price_guard before update of price,price_type on public.custom_plans
for each row execute function private.audit_price_guard();

-- Merchandise lead workflow; explicit contact permission only. Existing interests are retained.
alter table public.merch_interest
  add column if not exists contact_ok boolean not null default false,
  add column if not exists fulfilment_status text not null default 'interested'
    check (fulfilment_status in ('interested','contacted','payment_pending','confirmed','delivered')),
  add column if not exists updated_at timestamptz not null default now();

create or replace function private.valid_merch_variant(p_item text,p_colour text,p_size text)
returns boolean language sql immutable set search_path='' as $$
select exists(select 1 from (values
('come-alone-baby-tee', array['Bone','Rose','Ink'], array['XS','S','M','L','XL','XXL']),
('group-chat-box-tee', array['Ink','Bone','Sage'], array['XS','S','M','L','XL','XXL']),
('chai-break-tank', array['Plum','Bone','Sun'], array['XS','S','M','L','XL','XXL']),
('table-starter-longsleeve', array['Bone','Violet'], array['XS','S','M','L','XL','XXL']),
('host-mode-polo', array['Sage','Bone','Ink'], array['XS','S','M','L','XL','XXL']),
('sunday-plans-dress', array['Bone','Sky'], array['XS','S','M','L','XL','XXL']),
('night-walk-camp-shirt', array['Ink','Rust'], array['XS','S','M','L','XL','XXL']),
('show-up-trousers', array['Bone','Ink','Rust'], array['XS','S','M','L','XL','XXL']),
('rooftop-wrap-skirt', array['Rust','Sage','Ink'], array['XS','S','M','L','XL','XXL']),
('strangers-to-friends-hoodie', array['Bone','Ink','Violet'], array['XS','S','M','L','XL','XXL']),
('regulars-cardigan', array['Sun','Bone'], array['XS','S','M','L','XL','XXL']),
('group-chat-tee-men', array['Ink','Bone','Sage'], array['XS','S','M','L','XL','XXL']),
('pickleball-polo', array['Bone','Sky','Ink'], array['XS','S','M','L','XL','XXL']),
('late-table-camp-shirt', array['Rust','Ink','Bone'], array['XS','S','M','L','XL','XXL']),
('show-up-chinos', array['Bone','Ink','Sage'], array['XS','S','M','L','XL','XXL']),
('run-club-shorts', array['Ink','Violet'], array['XS','S','M','L','XL','XXL']),
('plan-b-zip-jacket', array['Forest','Ink'], array['XS','S','M','L','XL','XXL']),
('sunrise-trek-cap', array['Ink','Bone','Violet'], array['One size']),
('board-games-tote', array['Bone','Ink'], array['One size']),
('chai-club-scarf', array['Rust','Violet','Bone'], array['One size'])
) as v(item,colours,sizes) where item=p_item and p_colour=any(colours) and p_size=any(sizes))
$$;
revoke all on function private.valid_merch_variant(text,text,text) from public,anon,authenticated;
-- Keep old signature working during the frontend rollout, but it does not imply contact consent.
create or replace function public.join_merch_drop(p_item text,p_colour text,p_size text,p_contact_ok boolean)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid := private.current_user_id();
begin
  if me is null then raise exception 'Log in to join the drop' using errcode='insufficient_privilege'; end if;
  if not private.valid_merch_variant(p_item,p_colour,p_size) then raise exception 'Choose a valid product, colour and size' using errcode='check_violation'; end if;
  insert into public.merch_interest(user_id,item,colour,size,contact_ok) values(me,p_item,p_colour,p_size,coalesce(p_contact_ok,false))
  on conflict(user_id,item) do update set colour=excluded.colour,size=excluded.size,contact_ok=excluded.contact_ok,updated_at=now()
    where merch_interest.fulfilment_status in ('interested','contacted');
  if not found then raise exception 'This drop is already being fulfilled. Contact support for changes'; end if;
end $$;
create or replace function public.join_merch_drop(p_item text,p_colour text,p_size text)
returns void language sql security definer set search_path='' as $$
  select public.join_merch_drop(p_item,p_colour,p_size,false)
$$;
create or replace function public.leave_merch_drop(p_item text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.merch_interest where user_id=private.current_user_id() and item=p_item and fulfilment_status not in ('interested','contacted')) then
    raise exception 'This drop is already being fulfilled. Contact support to cancel';
  end if;
  delete from public.merch_interest where user_id=private.current_user_id() and item=p_item;
end $$;
-- Only main admins with an unlocked MFA session can view or change fulfilment.
create or replace function public.admin_merch_queue(p_limit int default 50,p_offset int default 0)
returns table(id bigint,item text,colour text,size text,member_name text,phone text,contact_ok boolean,fulfilment_status text,created_at timestamptz,total_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Main admin only' using errcode='insufficient_privilege'; end if;
  return query select m.id,m.item,m.colour,m.size,u.display_name,
    case when m.contact_ok and coalesce(up.whatsapp_ok,false) then up.phone else null end,
    m.contact_ok,m.fulfilment_status,m.created_at,count(*) over()
    from public.merch_interest m join public.users u on u.id=m.user_id
    left join public.user_private up on up.user_id=m.user_id
    where u.auth_id is not null and not u.is_banned
    order by m.created_at desc,m.id desc limit greatest(1,least(100,p_limit)) offset greatest(0,p_offset);
end $$;
create or replace function public.admin_merch_set_status(p_id bigint,p_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Main admin only' using errcode='insufficient_privilege'; end if;
  update public.merch_interest set fulfilment_status=p_status,updated_at=now() where id=p_id
    and p_status in ('interested','contacted','payment_pending','confirmed','delivered');
  if not found then raise exception 'Unknown drop or invalid status'; end if;
end $$;
revoke all on function public.join_merch_drop(text,text,text,boolean),public.admin_merch_queue(int,int),public.admin_merch_set_status(bigint,text) from public,anon;
grant execute on function public.join_merch_drop(text,text,text,boolean),public.admin_merch_queue(int,int),public.admin_merch_set_status(bigint,text) to authenticated;
drop policy if exists merch_own on public.merch_interest;
create policy merch_own on public.merch_interest for select to authenticated
using (user_id=private.current_user_id() or private.is_admin());

-- Legacy bookings with existing checkout orders retain the ability to settle them.
create or replace function public.payment_reserve_checkout(p_user uuid, p_ref text, p_request bigint default null, p_party integer default 1, p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype; p public.payments%rowtype; amount_paise bigint;
begin
 if p_request is null then raise exception 'Request a seat and wait for approval before paying'; end if;
 if p_party is null or p_party not between 1 and 2 then raise exception 'Select one or two participants'; end if;
 if not exists(select 1 from public.users where id=p_user and not is_banned) then raise exception 'Account not available'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_ref,0));
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true then raise exception 'This event is not open'; end if;
 if c.starts_at is null then raise exception 'Event time not available'; end if;
 if now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then raise exception 'Booking and payment close one hour before the event'; end if;
 if c.price_type='free' or c.price<=0 then raise exception 'This event is free'; end if;
 select * into r from public.plan_requests where user_id=p_user and plan_ref=p_ref;
 if r.id is distinct from p_request or r.status is distinct from 'approved' or r.paid_at is not null then raise exception 'Seat is not eligible for payment'; end if;
 p_party:=r.party_size;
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
 if not exists (select 1 from public.host_profiles h where h.id=c.host_id and h.status='active' and h.deleted_at is null) then raise exception 'Host assignment is pending. Payment will open after a host is assigned'; end if;
 insert into public.payments(user_id,plan_ref,request_id,party_size,icebreaker,amount,rzp_order_id)
 values(p_user,p_ref,p_request,p_party,left(p_ice,300),amount_paise,'pending_'||gen_random_uuid()::text) returning * into p;
 return to_jsonb(p);
end $$;

revoke all on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) from public,anon,authenticated;
grant execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) to service_role;
