-- Run against an empty disposable database only.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema auth;
create schema private;
create table public.santa_games(id int);
create table public.santa_players(id int);
create table public.santa_pairs(id int);
create table public.santa_media(id bigint generated always as identity);
create table public.santa_votes(id int);
create table public.santa_join_requests(id int);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function private.current_user_id() returns uuid language sql stable as $$select auth.uid()$$;
create table public.cities(slug text,is_live boolean);
create table public.custom_plans(plan_ref text,status text,is_active boolean,deleted_at timestamptz);
create table public.plan_interest(device_id uuid,plan_ref text,user_id uuid,reaction text,primary key(device_id,plan_ref));
insert into public.cities values ('ahmedabad',true),('jaipur',true),('mumbai',false);
insert into public.custom_plans values ('plan-historical-ahmedabad','approved',true,null);
\ir ../migrations/20261211000000_santa_swipe_api_parity.sql
select public.record_discover_swipe('20000000-0000-4000-8000-000000000001','plan-historical-ahmedabad','right');
\ir ../migrations/20261211130000_discover_template_catalog.sql
\ir ../migrations/20261211130000_discover_template_catalog.sql
do $$
declare
  device uuid := '20000000-0000-4000-8000-000000000001';
  sport text;
  ref text;
  n bigint;
begin
  select positive_votes into n from public.discover_swipe_counts(array['plan-historical-ahmedabad']);
  if n is distinct from 1 then raise exception 'Historical vote changed'; end if;
  foreach sport in array array['pickleball','turf-cricket','badminton','padel','tennis','table-tennis','turf-football','basketball'] loop
    ref := 'idea-'||sport||'-ahmedabad';
    perform public.record_discover_swipe(device,ref,'right');
    perform public.record_discover_swipe(device,ref,'right');
    select positive_votes into n from public.discover_swipe_counts(array[ref]);
    if n is distinct from 1 then raise exception 'Duplicate vote: %',sport; end if;
    select positive_votes into n from public.discover_swipe_counts(array['idea-'||sport||'-jaipur']);
    if n is distinct from 0 then raise exception 'Cross-city vote: %',sport; end if;
    perform public.record_discover_swipe(device,ref,null);
    select positive_votes into n from public.discover_swipe_counts(array[ref]);
    if n is distinct from 0 then raise exception 'Undo failed: %',sport; end if;
    begin
      perform public.record_discover_swipe(device,'idea-'||sport||'-mumbai','right');
      raise exception 'Non-live city was accepted';
    exception when others then if SQLERRM <> 'Plan unavailable' then raise; end if;
    end;
  end loop;
  if not has_function_privilege('anon','public.record_discover_swipe(uuid,text,text)','EXECUTE') or
     not has_function_privilege('authenticated','public.record_discover_swipe(uuid,text,text)','EXECUTE') then
    raise exception 'Expected API privileges missing';
  end if;
  raise notice 'PASS: eight sports, duplicate protection, city isolation, undo, history and grants';
end $$;
