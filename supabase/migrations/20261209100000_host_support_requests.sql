-- Host support is advisory only: no event or booking changes happen via these RPCs.
create table public.host_support_requests (
  id bigint generated always as identity primary key,
  host_id bigint not null references public.host_profiles(id),
  plan_ref text,
  kind text not null check (kind in ('Event change','Cancellation request','Guest issue','General support')),
  message text not null check (char_length(message) between 3 and 2000),
  status text not null default 'open' check (status in ('open','in_review','resolved')),
  team_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.host_support_requests enable row level security;
revoke all on public.host_support_requests from public, anon, authenticated;
create index host_support_by_host on public.host_support_requests(host_id, created_at desc);
create function public.host_create_support(p_plan_ref text, p_kind text, p_message text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare h bigint := private.my_host_id(); result bigint;
begin
  if h is null then raise exception 'Active host required' using errcode='42501'; end if;
  if p_plan_ref is not null and not private.is_plan_host(p_plan_ref) then raise exception 'Only your own events' using errcode='42501'; end if;
  insert into public.host_support_requests(host_id,plan_ref,kind,message)
  values(h,p_plan_ref,p_kind,trim(p_message)) returning id into result;
  return result;
end $$;
create function public.host_support_list()
returns setof public.host_support_requests language sql stable security definer set search_path = '' as $$
  select * from public.host_support_requests where host_id=private.my_host_id() order by created_at desc
$$;
create function public.admin_host_support_list()
returns table(id bigint, host_id bigint, host_name text, plan_ref text, kind text, message text, status text, team_note text, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admin required' using errcode='42501'; end if;
  return query select s.id,s.host_id,h.name,s.plan_ref,s.kind,s.message,s.status,s.team_note,s.created_at,s.updated_at from public.host_support_requests s join public.host_profiles h on h.id=s.host_id order by s.created_at desc;
end $$;
create function public.admin_update_host_support(p_id bigint,p_status text,p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admin required' using errcode='42501'; end if;
  if length(coalesce(p_note,''))>2000 then raise exception 'Note too long'; end if;
  update public.host_support_requests set status=p_status,team_note=nullif(trim(p_note),''),updated_at=now() where id=p_id;
  if not found then raise exception 'Support request not found'; end if;
end $$;
revoke execute on function public.host_create_support(text,text,text), public.host_support_list(), public.admin_host_support_list(), public.admin_update_host_support(bigint,text,text) from public, anon;
grant execute on function public.host_create_support(text,text,text), public.host_support_list(), public.admin_host_support_list(), public.admin_update_host_support(bigint,text,text) to authenticated;
