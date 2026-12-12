-- WhatsApp assistant pilot: service-only reads and inbound deduplication.
-- No message bodies, phone numbers or LLM credentials are stored here.
create table public.wa_assistant_inbound (
  message_id text primary key check (char_length(message_id) between 1 and 256),
  received_at timestamptz not null default now()
);
alter table public.wa_assistant_inbound enable row level security;
revoke all on public.wa_assistant_inbound from public, anon, authenticated;
grant insert, select, delete on public.wa_assistant_inbound to service_role;

create function public.wa_assistant_snapshot(p_phone text, p_intent text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member_id uuid; result jsonb;
begin
  if p_phone is null or p_phone !~ '^[1-9][0-9]{7,14}$' then
    return jsonb_build_object('linked', false);
  end if;
  if p_intent = 'events' then
    select coalesce(jsonb_agg(to_jsonb(e) order by e.starts_at), '[]'::jsonb) into result
    from (select title, city_slug, starts_at, plan_ref
          from public.custom_plans
          where status = 'approved' and deleted_at is null and is_active
            and starts_at > now() + interval '1 hour'
          order by starts_at limit 5) e;
    return jsonb_build_object('events', result);
  end if;
  -- Require the authenticated phone AND the verified profile phone to agree.
  select u.id into member_id
  from auth.users a
  join public.users u on u.auth_id = a.id
  join public.user_private p on p.user_id = u.id
  where a.phone_confirmed_at is not null
    and ltrim(a.phone, '+') = p_phone
    and p.phone = '+' || p_phone
    and p.phone_verified_at is not null
    and not u.is_banned;
  if member_id is null then return jsonb_build_object('linked', false); end if;
  if p_intent = 'bookings' then
    select coalesce(jsonb_agg(to_jsonb(b) order by b.starts_at nulls last), '[]'::jsonb) into result
    from (select r.plan_ref, r.status, r.party_size, c.title, c.starts_at
          from public.plan_requests r
          left join public.custom_plans c on c.plan_ref = r.plan_ref
          where r.user_id = member_id
          order by r.updated_at desc limit 8) b;
    return jsonb_build_object('linked', true, 'bookings', result);
  elsif p_intent = 'profile' then
    select jsonb_build_object(
      'score', u.profile_score,
      'missing', to_jsonb(array_remove(array[
        case when nullif(trim(u.display_name),'') is null then 'display name' end,
        case when u.city_slug is null then 'city' end,
        case when nullif(trim(u.occupation),'') is null then 'profession' end,
        case when nullif(trim(u.bio),'') is null then 'bio' end,
        case when u.avatar_url is null then 'profile photo' end,
        case when p.full_name is null then 'full name' end,
        case when p.date_of_birth is null then 'date of birth' end,
        case when p.gender is null then 'gender' end,
        case when p.email_verified_at is null then 'verified email' end,
        case when p.accepted_rules_at is null then 'house rules' end
      ], null))
    ) into result
    from public.users u join public.user_private p on p.user_id=u.id
    where u.id=member_id;
    return jsonb_build_object('linked', true, 'profile', result);
  end if;
  return jsonb_build_object('linked', true);
end $$;
revoke all on function public.wa_assistant_snapshot(text,text) from public, anon, authenticated;
grant execute on function public.wa_assistant_snapshot(text,text) to service_role;
