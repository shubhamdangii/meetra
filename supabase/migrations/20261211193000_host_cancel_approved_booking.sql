-- Host reversal of an approved but unchecked-in booking.
begin;
create or replace function public.host_cancel_approved_booking(p_id bigint,p_ref text,p_party_size integer,p_note text)
returns text
language plpgsql security definer set search_path to ''
as $$
declare
  r public.plan_requests%rowtype;
  e public.custom_plans%rowtype;
  note text := btrim(coalesce(p_note,''));
  refund_url text;
  refund_secret text;
  recipient uuid;
begin
  if auth.uid() is null or not coalesce(private.is_plan_host(p_ref),false) then
    raise exception 'Assigned host only' using errcode='42501';
  end if;
  if note !~ '[^[:space:]]' or char_length(note)>500 then
    raise exception 'Enter a cancellation note (1–500 characters)' using errcode='22023';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  if not found or e.deleted_at is not null or e.status<>'approved' or not e.is_active or e.ends_at is null or now()>=e.ends_at then
    raise exception 'This event is no longer active' using errcode='22023';
  end if;
  perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
    where h.id=e.host_id and u.auth_id=auth.uid() and not u.is_banned and h.status='active' and h.deleted_at is null for share of h,u;
  if not found then raise exception 'Assigned host only' using errcode='42501'; end if;
  select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
  if not found or r.status<>'approved' or r.checked_in_at is not null or r.party_size is distinct from p_party_size
    or r.user_id=private.current_user_id() then
    raise exception 'Booking changed or is not eligible for cancellation. Refresh the guest list.' using errcode='22023';
  end if;
  -- Existing triggers handle capacity, queue, door tokens and booking emails.
  update public.plan_requests set status='cancelled' where id=r.id;
  perform private.log('host_cancel_booking','seat_request',r.id::text,'Host cancelled an approved booking',
    jsonb_build_object('plan_ref',p_ref,'note',note,'actor_role','host','party_size',r.party_size));
  perform private.notify(r.user_id,'seat_declined','Your booking was cancelled by the host',
    'Your booking for ' || private.plan_title(p_ref) || ' was cancelled. Host note: ' || note,'/saved/');
  -- Host-initiated reversals must not use the guest's voluntary cancellation policy.
  -- Queue the remaining refundable amount using the existing refund worker and notify admins.
  if r.paid_at is not null then
    begin
      select value into refund_url from private.app_settings where key='pay_refund_url';
      select value into refund_secret from private.app_settings where key='admin_push_secret';
      if refund_url is not null and refund_url<>'' and refund_secret is not null and refund_secret<>'' then
        insert into public.refunds(payment_id,amount,reason,source,status,decided_at)
        select p.id,private.refundable(p.id),'Host cancelled approved booking','auto','processing',now()
        from public.payments p where p.request_id=r.id and p.status in ('paid','partially_refunded','refund_failed')
          and private.refundable(p.id)>0
          and not exists(select 1 from public.refunds x where x.payment_id=p.id and x.status in ('pending_approval','processing'));
        if found then
          update public.plan_requests set refund_status='pending' where id=r.id;
          perform net.http_post(url:=refund_url,body:=jsonb_build_object('request_id',r.id),
            headers:=jsonb_build_object('content-type','application/json','x-push-secret',refund_secret),timeout_milliseconds:=8000);
        end if;
      end if;
    exception when others then
      -- The admin alert below still allows manual refund review.
      raise warning 'Host booking cancellation refund requires review';
    end;
    for recipient in select private.main_admin_ids() loop
      perform private.notify(recipient,'team_seat_review','Host cancelled a paid booking',
        'Review refund for booking #' || r.id || ' at ' || private.plan_title(p_ref) || '.','/admin/');
    end loop;
  end if;
  return 'cancelled';
end;
$$;
revoke all on function public.host_cancel_approved_booking(bigint,text,integer,text) from public,anon,authenticated;
grant execute on function public.host_cancel_approved_booking(bigint,text,integer,text) to authenticated;
commit;
