begin;

alter table private.booking_email_outbox add column state_changed_at timestamptz;

create function private.set_booking_email_state_time()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.state_changed_at := new.created_at;
  elsif new.state is distinct from old.state then
    new.state_changed_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function private.set_booking_email_state_time() from public, anon, authenticated;

create trigger booking_email_state_time
before insert or update of state on private.booking_email_outbox
for each row execute function private.set_booking_email_state_time();

create function public.admin_booking_email_status(p_request_ids bigint[])
returns table (request_id bigint, kind text, state text, state_changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_team() then
    raise exception 'Team only' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(cardinality(p_request_ids), 0) > 50 then
    raise exception 'At most 50 requests are supported' using errcode = '22023';
  end if;
  return query
  select r.id, latest.kind, latest.state, coalesce(latest.state_changed_at, case
    when latest.state = 'pending' and latest.claimed_at is null then latest.created_at
    when latest.state = 'sending' then latest.claimed_at
  end)
  from public.plan_requests r
  join lateral (
    select q.kind, q.state, q.state_changed_at, q.created_at, q.claimed_at
    from private.booking_email_outbox q where q.request_id = r.id
    order by q.id desc limit 1
  ) latest on true
  where r.id = any(p_request_ids) and private.can_manage_plan(r.plan_ref);
end;
$$;
revoke all on function public.admin_booking_email_status(bigint[]) from public, anon, authenticated;
grant execute on function public.admin_booking_email_status(bigint[]) to authenticated;

commit;
