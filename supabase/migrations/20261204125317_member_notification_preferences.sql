-- Member push settings. Dismissal is account-level; push subscriptions stay per browser/device.
create table if not exists public.member_notification_preferences (
  user_id uuid primary key references public.users (id) on delete cascade,
  prompt_dismissed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.member_notification_preferences enable row level security;
revoke all on public.member_notification_preferences from public, anon, authenticated;

create or replace function public.member_notification_prompt_dismissed()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_notification_preferences
    where user_id = private.current_user_id() and prompt_dismissed_at is not null
  )
$$;

create or replace function public.dismiss_member_notification_prompt()
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id();
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  insert into public.member_notification_preferences as prefs (user_id, prompt_dismissed_at)
  values (me, now())
  on conflict (user_id) do update set prompt_dismissed_at = coalesce(prefs.prompt_dismissed_at, now()), updated_at = now();
end $$;

create or replace function public.remove_my_push_sub(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id();
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  delete from public.admin_push_subs where endpoint = p_endpoint and user_id = me;
end $$;

revoke all on function public.member_notification_prompt_dismissed(), public.dismiss_member_notification_prompt(), public.remove_my_push_sub(text) from public, anon;
grant execute on function public.member_notification_prompt_dismissed(), public.dismiss_member_notification_prompt(), public.remove_my_push_sub(text) to authenticated;
