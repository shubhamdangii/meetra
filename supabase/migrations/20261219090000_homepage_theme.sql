begin;
-- Public presentation only. Keep identities, sessions and audit data out of Realtime.
create table if not exists public.homepage_theme (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'default' check (mode in ('default','automatic','manual')),
  month integer,
  revision bigint not null default 0 check (revision >= 0),
  check ((mode='manual' and month is not null and month between 1 and 12)
       or (mode<>'manual' and month is null))
);
alter table public.homepage_theme enable row level security;
revoke all on public.homepage_theme from public,anon,authenticated;
grant select on public.homepage_theme to anon,authenticated;
drop policy if exists theme_read on public.homepage_theme;
create policy theme_read on public.homepage_theme for select to anon,authenticated using (true);
insert into public.homepage_theme(singleton) values(true) on conflict do nothing;

create or replace function public.admin_set_homepage_theme(p_mode text,p_month integer,p_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare updated public.homepage_theme;
begin
  if private.is_admin() is not true then
    raise exception 'Verified main admin required' using errcode='42501';
  end if;
  update public.homepage_theme set mode=p_mode, month=p_month, revision=revision+1
  where singleton and revision=p_revision returning * into updated;
  if not found then raise exception 'Theme changed elsewhere. Review the latest selection and retry.'; end if;
  return to_jsonb(updated);
end $$;
revoke all on function public.admin_set_homepage_theme(text,integer,bigint) from public,anon,authenticated;
grant execute on function public.admin_set_homepage_theme(text,integer,bigint) to authenticated;
do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='homepage_theme') then
   alter publication supabase_realtime add table public.homepage_theme;
 end if;
end $$;
notify pgrst, 'reload schema';
commit;
