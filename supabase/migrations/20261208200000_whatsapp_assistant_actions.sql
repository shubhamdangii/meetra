-- Phase 2: confirmation-bound member actions. This migration does not send messages.
create table private.wa_pending_action (
  member_id uuid primary key references public.users(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  action jsonb not null,
  expected jsonb not null,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
revoke all on private.wa_pending_action from public, anon, authenticated;

create function public.wa_assistant_action(p_phone text, p_command jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid; pending private.wa_pending_action%rowtype;
  u public.users%rowtype; e public.custom_plans%rowtype; r public.plan_requests%rowtype;
  cmd jsonb := p_command; kind text; ref text; field text; val text; party int;
  expected jsonb; preview boolean; v_token uuid; outcome text;
begin
  if p_phone is null or p_phone !~ '^[1-9][0-9]{7,14}$' or jsonb_typeof(cmd) is distinct from 'object' then
    return jsonb_build_object('outcome','invalid');
  end if;
  -- Authenticate against both the verified Auth phone and the verified profile.
  -- Lock the identity and member row so actions for a member are serialized.
  select us.id into uid from auth.users a
    join public.users us on us.auth_id=a.id join public.user_private p on p.user_id=us.id
    where a.phone_confirmed_at is not null and ltrim(a.phone,'+')=p_phone
    and p.phone='+'||p_phone and p.phone_verified_at is not null and not us.is_banned
    for update of us, a, p;
  if uid is null then return jsonb_build_object('outcome','unlinked'); end if;
  delete from private.wa_pending_action where member_id=uid and expires_at<=now();
  preview := cmd->>'kind' is distinct from 'confirm';
  if not preview then
    if coalesce(cmd->>'token','') !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
      return jsonb_build_object('outcome','invalid');
    end if;
    select * into pending from private.wa_pending_action
      where member_id=uid and token=(cmd->>'token')::uuid and expires_at>now() for update;
    if not found then return jsonb_build_object('outcome','expired'); end if;
    cmd := pending.action;
    -- Consume on every successful execution or stale outcome; transaction errors roll back.
    delete from private.wa_pending_action where member_id=uid;
  end if;
  kind := cmd->>'kind';
  if kind in ('book','cancel') then
    ref := cmd->>'ref';
    if ref is null or ref !~ '^[a-z0-9][a-z0-9-]{2,120}$' then return jsonb_build_object('outcome','invalid'); end if;
    -- Same per-user checkout lock as Razorpay, then existing event allocation lock.
    perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||ref,0));
    perform private.lock_event_seats(ref,true);
    select * into e from public.custom_plans where plan_ref=ref for update;
    if not found or e.deleted_at is not null or e.status<>'approved' or e.starts_at<=now() then
      return jsonb_build_object('outcome','closed');
    end if;
    select * into r from public.plan_requests where user_id=uid and plan_ref=ref for update;
    if e.price_type is distinct from 'free' and e.price>0 or r.paid_at is not null
       or exists(select 1 from public.payments where user_id=uid and plan_ref=ref and status in
           ('created','failed','paid','refund_pending','refund_failed','partially_refunded')) then
      return jsonb_build_object('outcome','website','ref',ref);
    end if;
    if kind='book' then
      if coalesce(cmd->>'party','') not in ('1','2') then return jsonb_build_object('outcome','invalid'); end if;
      party := (cmd->>'party')::int;
      if e.is_active is not true or not private.plan_open(ref) then return jsonb_build_object('outcome','closed'); end if;
      if r.id is not null and r.status<>'cancelled' then return jsonb_build_object('outcome','exists','status',r.status); end if;
    else
      if r.id is null or r.status not in ('pending','waitlisted','approved') or r.auto_closed_at is not null then
        return jsonb_build_object('outcome','not_cancellable');
      end if;
    end if;
    expected := jsonb_build_object('event_updated',e.updated_at,'request_id',r.id,'request_updated',r.updated_at,'status',r.status);
    if not preview then
      if pending.expected is distinct from expected then return jsonb_build_object('outcome','stale'); end if;
      if kind='book' then
        -- Match website request behavior; approval stays with the existing team/queue.
        outcome := case when e.seats-private.confirmed_event_seats(ref)<party then 'waitlisted' else 'pending' end;
        if r.id is null then
          insert into public.plan_requests(user_id,plan_ref,party_size,status) values(uid,ref,party,outcome) returning * into r;
        else
          update public.plan_requests set status=outcome,party_size=party,icebreaker=null where id=r.id and user_id=uid returning * into r;
        end if;
      else
        update public.plan_requests set status='cancelled' where id=r.id and user_id=uid returning * into r;
      end if;
      -- Existing database triggers can change queue states; report the committed row.
      select * into r from public.plan_requests where id=r.id and user_id=uid;
      return jsonb_build_object('outcome','done','kind',kind,'status',r.status,'ref',ref);
    end if;
  elsif kind='profile' then
    field := cmd->>'field'; val := trim(cmd->>'value');
    if val is null or val='' or val ~ '[[:cntrl:]]' or field is null
       or field not in ('display_name','occupation','bio','city_slug') then
      return jsonb_build_object('outcome','invalid');
    end if;
    if (field='display_name' and char_length(val)>60) or (field='occupation' and char_length(val)>80)
       or (field='bio' and char_length(val)>500) or (field='city_slug' and not exists(select 1 from public.cities where slug=val and is_live)) then
      return jsonb_build_object('outcome','invalid');
    end if;
    select * into u from public.users where id=uid;
    expected := jsonb_build_object('updated',u.updated_at);
    if not preview then
      if pending.expected is distinct from expected then return jsonb_build_object('outcome','stale'); end if;
      update public.users set
        display_name=case when field='display_name' then val else display_name end,
        occupation=case when field='occupation' then val else occupation end,
        bio=case when field='bio' then val else bio end,
        city_slug=case when field='city_slug' then val else city_slug end where id=uid;
      perform private.refresh_profile_status(uid);
      return jsonb_build_object('outcome','done','kind','profile','field',field);
    end if;
  else
    return jsonb_build_object('outcome','invalid');
  end if;
  -- Store only validated fields, no arbitrary extra input. New preview replaces old one.
  cmd := case when kind='profile' then jsonb_build_object('kind',kind,'field',field,'value',val)
    when kind='book' then jsonb_build_object('kind',kind,'ref',ref,'party',party)
    else jsonb_build_object('kind',kind,'ref',ref) end;
  insert into private.wa_pending_action(member_id,token,action,expected,expires_at)
    values(uid,gen_random_uuid(),cmd,expected,now()+interval '10 minutes')
    on conflict(member_id) do update set token=excluded.token,action=excluded.action,expected=excluded.expected,expires_at=excluded.expires_at
    returning wa_pending_action.token into v_token;
  return jsonb_build_object('outcome','preview','token',v_token,'kind',kind,'ref',ref,'title',e.title,
    'starts_at',e.starts_at,'party',coalesce(party,r.party_size),'field',field,'value',val);
end $$;
revoke all on function public.wa_assistant_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.wa_assistant_action(text,jsonb) to service_role;
