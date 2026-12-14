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

\ir ../migrations/20261214000000_discover_30_day_ranking.sql
begin;
insert into public.plan_interest(device_id,plan_ref,user_id,reaction,swipe_direction,swiped_at)
values
  ('30000000-0000-4000-8000-000000000001','idea-cake-painting-ahmedabad',null,'interested','right',now() - interval '720 hours'),
  ('30000000-0000-4000-8000-000000000002','idea-cake-painting-ahmedabad',null,'interested','right',now() - interval '720 hours 1 second'),
  ('30000000-0000-4000-8000-000000000003','idea-cake-painting-ahmedabad',null,'interested',null,null),
  ('30000000-0000-4000-8000-000000000004','idea-cake-painting-ahmedabad','40000000-0000-4000-8000-000000000001','interested','right',now() - interval '12 hours'),
  ('30000000-0000-4000-8000-000000000005','idea-cake-painting-ahmedabad','40000000-0000-4000-8000-000000000001','interested','right',now()),
  ('30000000-0000-4000-8000-000000000006','idea-cake-painting-ahmedabad','40000000-0000-4000-8000-000000000002','interested','right',now() - interval '12 hours'),
  ('30000000-0000-4000-8000-000000000007','idea-cake-painting-ahmedabad','40000000-0000-4000-8000-000000000002','skip','left',now()),
  ('30000000-0000-4000-8000-000000000008','idea-cake-painting-ahmedabad','40000000-0000-4000-8000-000000000003','interested','right',now() - interval '12 hours'),
  ('30000000-0000-4000-8000-000000000009','idea-cake-painting-ahmedabad','40000000-0000-4000-8000-000000000003','interested',null,now()),
  ('30000000-0000-4000-8000-000000000001','idea-cake-painting-jaipur',null,'interested','right',now());

set local role anon;
do $$
declare n bigint;
begin
  select positive_votes into n from public.discover_swipe_counts(array['idea-cake-painting-ahmedabad']);
  if n is distinct from 2 then raise exception 'Expected two unique 30-day Ahmedabad votes, got %', n; end if;
  select positive_votes into n from public.discover_swipe_counts(array['idea-cake-painting-jaipur']);
  if n is distinct from 1 then raise exception 'Expected one separate Jaipur vote, got %', n; end if;
end $$;
reset role;

do $$
begin
  if not exists (
    select 1 from public.plan_interest
    where device_id='30000000-0000-4000-8000-000000000002' and swipe_direction='right'
  ) then raise exception 'Expired vote was removed'; end if;
  raise notice 'PASS: 30-day cutoff, duplicate votes, later passes and undo, and retention';
end $$;
rollback;
