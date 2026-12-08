-- Community chat: additive only. Apply only after explicit migration approval.
set local lock_timeout = '3s';

create table public.community_messages (
  id bigint generated always as identity primary key,
  plan_ref text not null,
  sender_id uuid references public.users(id) on delete set null,
  sender_name text not null,
  sender_avatar text,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  hidden_at timestamptz
);
create index community_messages_room_idx on public.community_messages(plan_ref, id desc);
create index community_messages_sender_idx on public.community_messages(sender_id, created_at desc);
create table private.community_reads (
  plan_ref text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  last_id bigint not null,
  primary key (plan_ref, user_id)
);
create table private.community_reports (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.community_messages(id) on delete cascade,
  reporter_id uuid references public.users(id) on delete set null,
  reason text not null check (char_length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.users(id) on delete set null,
  unique(message_id, reporter_id)
);
alter table public.community_messages enable row level security;
alter table private.community_reads enable row level security;
alter table private.community_reports enable row level security;
revoke all on public.community_messages, private.community_reads, private.community_reports from public, anon, authenticated;
grant select on public.community_messages to authenticated;

-- Membership is derived from bookings, never from a client-supplied user ID.
create function private.community_members(p_ref text)
returns table(user_id uuid, display_name text, avatar_url text, is_host boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.display_name, u.avatar_url, bool_or(m.host)
  from public.custom_plans c
  cross join lateral (
    select r.user_id, false as host from public.plan_requests r
      where r.plan_ref=c.plan_ref and private.door_eligible(r) and r.refund_status is null
    union all
    select h.user_id, true from public.host_profiles h
      where h.id=c.host_id and h.status='active' and h.deleted_at is null
  ) m
  join public.users u on u.id=m.user_id and not u.is_banned
  where c.plan_ref=p_ref and c.status='approved' and c.deleted_at is null
  group by u.id, u.display_name, u.avatar_url
$$;
revoke all on function private.community_members(text) from public, anon, authenticated;
create function private.community_access(p_ref text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from private.community_members(p_ref) m where m.user_id=private.current_user_id())
$$;
revoke all on function private.community_access(text) from public, anon, authenticated;
grant execute on function private.community_access(text) to authenticated;
create policy community_read on public.community_messages for select to authenticated
using (hidden_at is null and private.community_access(plan_ref));

create function public.community_rooms() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(room order by ends_at desc), '[]'::jsonb)
  from (
    select c.ends_at, jsonb_build_object('plan_ref',c.plan_ref,'title',c.title,
      'closes_at',c.ends_at+interval '7 days','can_send',now()<c.ends_at+interval '7 days',
      'unread',(select count(*) from public.community_messages m
        where m.plan_ref=c.plan_ref and m.hidden_at is null
        and m.sender_id is distinct from private.current_user_id()
        and m.id>coalesce((select r.last_id from private.community_reads r
          where r.plan_ref=c.plan_ref and r.user_id=private.current_user_id()),0))) room
    from public.custom_plans c where private.community_access(c.plan_ref)
  ) rooms
$$;
create function public.community_room(p_ref text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('plan_ref',c.plan_ref,'title',c.title,
    'closes_at',c.ends_at+interval '7 days','can_send',now()<c.ends_at+interval '7 days',
    'members',(select coalesce(jsonb_agg(to_jsonb(m) order by m.is_host desc,m.display_name),'[]'::jsonb) from private.community_members(p_ref) m))
  from public.custom_plans c where c.plan_ref=p_ref and private.community_access(p_ref)
$$;
create function public.community_send(p_ref text,p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.current_user_id(); mid bigint;
begin
  if uid is null then raise exception 'Chat unavailable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 5991));
  if not private.community_access(p_ref) or not exists(
    select 1 from public.custom_plans c where c.plan_ref=p_ref and c.ends_at+interval '7 days'>clock_timestamp()
  ) then raise exception 'Chat is unavailable or read-only'; end if;
  if p_body is null or char_length(trim(p_body)) not between 1 and 2000 then raise exception 'Enter 1–2000 characters'; end if;
  if (select count(*) from public.community_messages m where m.sender_id=uid and m.created_at>clock_timestamp()-interval '10 seconds')>=5
    then raise exception 'Please slow down'; end if;
  insert into public.community_messages(plan_ref,sender_id,sender_name,sender_avatar,body)
    select p_ref,u.id,u.display_name,u.avatar_url,trim(p_body) from public.users u where u.id=uid returning id into mid;
  return mid;
end $$;
create function public.community_mark_read(p_ref text,p_last_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.community_access(p_ref) then raise exception 'Chat unavailable'; end if;
  if not exists(select 1 from public.community_messages where plan_ref=p_ref and id=p_last_id and hidden_at is null) then return; end if;
  insert into private.community_reads(plan_ref,user_id,last_id) values(p_ref,private.current_user_id(),p_last_id)
    on conflict(plan_ref,user_id) do update set last_id=greatest(community_reads.last_id,excluded.last_id);
end $$;
create function public.community_report(p_message_id bigint,p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.community_messages;
begin
  select * into m from public.community_messages where id=p_message_id and hidden_at is null;
  if not found or not private.community_access(m.plan_ref) or m.sender_id=private.current_user_id() then raise exception 'Message unavailable'; end if;
  if p_reason is null or char_length(trim(p_reason)) not between 1 and 500 then raise exception 'Enter a reason (1–500 characters)'; end if;
  insert into private.community_reports(message_id,reporter_id,reason) values(m.id,private.current_user_id(),trim(p_reason))
    on conflict(message_id,reporter_id) do nothing;
end $$;
create function public.community_admin_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only'; end if;
  return (select coalesce(jsonb_agg(x order by x.created_at),'[]'::jsonb) from (
    select r.id,r.reason,r.created_at,m.plan_ref,m.body,m.sender_name,m.hidden_at
    from private.community_reports r join public.community_messages m on m.id=r.message_id
    where r.resolved_at is null order by r.created_at limit 100
  ) x);
end $$;
create function public.community_resolve_report(p_report_id bigint,p_hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare mid bigint;
begin
  if not private.is_admin() then raise exception 'Main admins only'; end if;
  update private.community_reports set resolved_at=now(),resolved_by=private.current_user_id()
    where id=p_report_id and resolved_at is null returning message_id into mid;
  if not found then raise exception 'Report unavailable'; end if;
  if p_hide then
    update public.community_messages set hidden_at=now() where id=mid and hidden_at is null;
    update private.community_reports set resolved_at=now(),resolved_by=private.current_user_id()
      where message_id=mid and resolved_at is null;
  end if;
end $$;
revoke all on function public.community_rooms(),public.community_room(text),public.community_send(text,text),
  public.community_mark_read(text,bigint),public.community_report(bigint,text),public.community_admin_reports(),
  public.community_resolve_report(bigint,boolean) from public, anon, authenticated;
grant execute on function public.community_rooms(),public.community_room(text),public.community_send(text,text),
  public.community_mark_read(text,bigint),public.community_report(bigint,text),public.community_admin_reports(),
  public.community_resolve_report(bigint,boolean) to authenticated;
alter publication supabase_realtime add table public.community_messages;
