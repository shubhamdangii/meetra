import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const migration = new URL('../../../supabase/migrations/20261211010000_seat_review_single_result.sql', import.meta.url);
const original = new URL('../../../supabase/migrations/20261210230000_full_event_review.sql', import.meta.url);
try {
  await db.exec(`
    create schema private; create schema auth;
    create role anon; create role authenticated;
    create table public.custom_plans(plan_ref text primary key, host_id bigint, seats integer, deleted_at timestamptz, status text, is_active boolean, starts_at timestamptz, booking_closes_at timestamptz);
    create table public.plan_requests(id bigint primary key, plan_ref text, status text, party_size integer, user_id bigint, auto_closed_at timestamptz);
    create table public.users(id bigint primary key, auth_id uuid, is_banned boolean);
    create table public.host_profiles(id bigint primary key, user_id bigint, status text, deleted_at timestamptz);
    insert into public.users values(10,'00000000-0000-0000-0000-000000000010',false);
    insert into public.host_profiles values(10,10,'active',null);
    insert into public.custom_plans values('open',10,8,null,'approved',true,now()+interval '1 day',null),
      ('closed',10,8,null,'approved',true,now()-interval '1 day',null);
    insert into public.plan_requests values(1,'open','pending',1,20,null),(2,'open','pending',1,20,null),
      (3,'open','waitlisted',1,20,null),(4,'closed','pending',1,20,null);
    create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000010'::uuid$$;
    create function private.can_manage_plan(text) returns boolean language sql as $$select current_setting('test.actor',true)='admin'$$;
    create function private.is_plan_host(text) returns boolean language sql as $$select current_setting('test.actor',true)='host'$$;
    create function private.current_user_id() returns bigint language sql as $$select 10::bigint$$;
    create function private.lock_event_seats(text,boolean) returns void language plpgsql as $$begin end$$;
    create function private.confirmed_event_seats(ref text) returns integer language sql as $$select coalesce(sum(party_size),0)::integer from public.plan_requests where plan_ref=ref and status='approved'$$;
    create function private.log(text,text,text,text,jsonb) returns void language plpgsql as $$begin end$$;
    create function public.admin_approve_seat_request(biginT,text,text,integer) returns table(outcome text,available_seats integer) language sql as $$select current_setting('test.delegate'),7$$;
    create function public.host_review_seat_request(bigint,text,text,integer,text) returns table(outcome text,available_seats integer) language sql as $$select current_setting('test.delegate'),6$$;
    set test.actor='admin'; set test.delegate='approved';
  `);
  const prior=(await readFile(original,'utf8')).match(/create function public\.review_event_seat_request[\s\S]*?end \$\$;/)[0];
  await db.exec(prior);
  const call=async(id=1,ref='open',expected='pending',decision='approved',reason=null)=>(await db.query('select * from public.review_event_seat_request($1,$2,$3,1,$4,$5)',[id,ref,expected,decision,reason])).rows;
  assert.deepEqual(await call(),[{outcome:'approved',available_seats:7},{outcome:'stale',available_seats:null}]);
  await db.exec('revoke all on function public.review_event_seat_request(bigint,text,text,integer,text,text) from public,anon; grant execute on function public.review_event_seat_request(bigint,text,text,integer,text,text) to authenticated');
  await db.exec(await readFile(migration,'utf8'));
  await db.exec('set role authenticated');
  assert.deepEqual(await call(),[{outcome:'approved',available_seats:7}]);
  await db.exec("set test.delegate='full'");
  assert.deepEqual(await call(),[{outcome:'full',available_seats:7}]);
  await db.exec("set test.actor='host'; set test.delegate='approved'");
  assert.deepEqual(await call(2),[{outcome:'approved',available_seats:6}]);
  assert.deepEqual(await call(3,'open','waitlisted'),[{outcome:'waitlisted',available_seats:8}]);
  assert.deepEqual(await call(3,'open','waitlisted','keep'),[{outcome:'kept',available_seats:8}]);
  assert.deepEqual(await call(4,'closed'),[{outcome:'closed',available_seats:8}]);
  assert.deepEqual(await call(999),[{outcome:'stale',available_seats:null}]);
  await db.exec("set test.actor='outsider'");
  await assert.rejects(call(),/Event team only/);
  await db.exec('reset role; set role anon');
  await assert.rejects(call(),/permission denied/);
  console.log('PASS: original duplicate reproduced; admin and host single-row approval; full, waitlist, keep, closed, stale, unauthorized and anon regression checks');
} finally { await db.close(); }
