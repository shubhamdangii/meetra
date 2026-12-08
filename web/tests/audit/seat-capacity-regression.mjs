// Uses a disposable PostgreSQL cluster to exercise independent transactions.
// Install embedded-postgres separately or set PG_EMBEDDED_MODULE to its ESM entry.
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { default: EmbeddedPostgres } = await import(process.env.PG_EMBEDDED_MODULE || 'embedded-postgres');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = name => readFile(path.join(root,name),'utf8');
const temp = await mkdtemp(path.join(tmpdir(),'minglos-seat-test-'));
const server = new EmbeddedPostgres({ databaseDir:temp, port:Number(process.env.TEST_PG_PORT || 55471),
  persistent:false, postgresFlags:['-c','unix_socket_directories=','-h','127.0.0.1'], onLog:process.env.DEBUG_PG ? console.log : () => {}, onError:console.error });
const clients=[];
async function connect() {
  const c=server.getPgClient(); await c.connect(); clients.push(c); return c;
}
const approve=(c,id,ref,status='pending',party=1)=>c.query(
  'select * from public.admin_approve_seat_request($1,$2,$3,$4)',[id,ref,status,party]).then(r=>r.rows[0]);
let started=false;
try {
  await server.initialise(); await server.start(); started=true;
  const a=await connect(), b=await connect(), watcher=await connect();
  await a.query(await read('supabase/tests/payment_fixture.sql'));
  await a.query(`
    alter table plan_requests add column auto_closed_at timestamptz, add column created_at timestamptz default now();
    create function private.can_manage_plan(ref text) returns boolean language sql as $$
      select current_setting('test.admin',true) = 'yes' $$;
    create function private.plan_started(ref text) returns boolean language sql as $$
      select exists(select 1 from public.custom_plans where plan_ref=ref and starts_at <= now()) $$;
    drop function private.plan_price(text);
    create function private.plan_price(ref text) returns table(seats int) language sql as $$
      select p.seats from public.custom_plans p where p.plan_ref=ref $$;
  `);
  const queue=await read('supabase/migrations/20261202010000_seat_queue_expired.sql');
  await a.query(queue.slice(queue.indexOf('create or replace function private.rebalance_waitlist'),
                          queue.indexOf('create or replace function private.expired_request_lock')));
  await a.query(await read('supabase/migrations/20261208090000_event_seat_capacity.sql'));
  const event=async(ref,seats)=>a.query("insert into custom_plans(plan_ref,seats,status,starts_at,booking_closes_at) values($1,$2,'approved',now()+interval '3 days',now()+interval '2 days')",[ref,seats]);
  const request=async(ref,size,status='pending')=>(await a.query("insert into plan_requests(plan_ref,party_size,status,user_id) values($1,$2,$3,gen_random_uuid()) returning id",[ref,size,status])).rows[0].id;
  const status=async id=>(await a.query('select status from plan_requests where id=$1',[id])).rows[0].status;
  await event('test-last-seat',2);
  await request('test-last-seat',1,'attended');
  const first=await request('test-last-seat',1), second=await request('test-last-seat',1);
  await assert.rejects(approve(a,first,'test-last-seat'),{code:'42501'});
  for(const c of [a,b]) await c.query("set test.admin='yes'");
  await a.query('begin');
  assert.deepEqual(await approve(a,first,'test-last-seat'),{outcome:'approved',available_seats:0});
  const secondPid=(await b.query('select pg_backend_pid() as pid')).rows[0].pid;
  const contender=approve(b,second,'test-last-seat','pending');
  try {
    let blocked=false;
    for(let i=0;i<100&&!blocked;i++){
      blocked=(await watcher.query('select cardinality(pg_blocking_pids($1)) > 0 as blocked',[secondPid])).rows[0].blocked;
      if(!blocked)await sleep(20);
    }
    assert.ok(blocked,'second connection must overlap the uncommitted first approval');
  } finally { await a.query('commit'); }
  assert.deepEqual(await contender,{outcome:'waitlisted',available_seats:0});
  assert.equal(await status(second),'waitlisted');
  await assert.rejects(a.query("update plan_requests set status='approved' where id=$1",[second]),{code:'23514'});
  await assert.rejects(a.query("update plan_requests set party_size=2 where id=$1",[first]),{code:'23514'});
  await assert.rejects(a.query("update custom_plans set seats=1 where plan_ref='test-last-seat'"),{code:'23514'});
  await a.query("update plan_requests set status='cancelled' where id=$1",[first]);
  assert.equal(await status(second),'pending');
  assert.equal((await approve(a,second,'test-last-seat')).outcome,'approved');
  await event('test-party',3);
  await request('test-party',2,'approved');
  const pair=await request('test-party',2);
  assert.deepEqual(await approve(a,pair,'test-party','waitlisted',2),{outcome:'waitlisted',available_seats:1});
  await a.query("update plan_requests set status='cancelled' where id=$1",[pair]);
  assert.equal((await approve(a,pair,'test-party','waitlisted',2)).outcome,'stale');
  await event('test-snapshot',2);
  const oldSnapshot=await request('test-snapshot',2,'declined');
  const newest=await request('test-snapshot',2);
  await b.query('begin isolation level repeatable read');
  await b.query('select count(*) from plan_requests');
  assert.equal((await approve(a,newest,'test-snapshot','pending',2)).outcome,'approved');
  await assert.rejects(approve(b,oldSnapshot,'test-snapshot','declined',2),{code:'40001'});
  await b.query('rollback');
  assert.deepEqual(await approve(b,oldSnapshot,'test-snapshot','declined',2),{outcome:'waitlisted',available_seats:0});
  await assert.rejects(a.query("insert into plan_requests(plan_ref, party_size, status, user_id) values ('test-snapshot',1,'approved',gen_random_uuid())"),{code:'23514'});
  // Exercise the pass, host check-in and notification functions used by the app.
  await a.query(`
    alter table public.users add column display_name text, add column avatar_url text;
    alter table plan_requests add column checked_in_at timestamptz, add column checked_in_by uuid;
    create function private.current_user_id() returns uuid language sql as $$
      select nullif(current_setting('test.member',true),'')::uuid $$;
    create function private.is_plan_host(ref text) returns boolean language sql as $$
      select current_setting('test.host',true) = 'yes' $$;
    create function private.plan_title(ref text) returns text language sql as $$ select ref $$;
    create table test_notifications(member uuid, kind text);
    create function private.notify(member uuid,kind text,title text,body text,link text)
      returns void language sql as $$ insert into public.test_notifications values(member,kind) $$;
    drop function private.plan_price(text);
    create function private.plan_price(ref text) returns table(seats int,price int,price_type text)
      language sql as $$ select p.seats,p.price,p.price_type from public.custom_plans p where p.plan_ref=ref $$;
  `);
  await a.query(queue.slice(queue.indexOf('CREATE OR REPLACE FUNCTION private.notify_member_seat'),
                         queue.indexOf('create or replace function private.rebalance_waitlist')));
  await a.query('create trigger notify_test_guest after update of status on plan_requests for each row execute function private.notify_member_seat()');
  await a.query(await read('supabase/migrations/20261206010000_door_pass_integrity.sql'));
  const ref='test-cancel-and-door';
  await event(ref,1);
  await a.query("update custom_plans set price=0,price_type='free' where plan_ref=$1",[ref]);
  const guestA=await request(ref,1,'approved'), guestB=await request(ref,1), guestC=await request(ref,1);
  const token=async id=>{
    await a.query("select set_config('test.member',user_id::text,false) from plan_requests where id=$1",[id]);
    return (await a.query('select public.my_door_token($1) as token',[id])).rows[0].token;
  };
  const passA=await token(guestA);
  assert.ok(passA);
  assert.equal(await token(guestB),null);
  await a.query("update plan_requests set status='cancelled' where id=$1",[guestA]);
  assert.equal(await token(guestA),null);
  await a.query("set test.admin='no'; set test.host='yes'");
  assert.equal((await a.query('select public.resolve_door_token($1) as id',[passA])).rows[0].id,null);
  await assert.rejects(a.query('select * from public.admin_check_in($1,$2)',[guestA,ref]),{code:'23514'});
  assert.equal(await status(guestB),'pending');
  assert.equal(await status(guestC),'waitlisted');
  assert.equal(await token(guestB),null);
  assert.deepEqual((await a.query("select count(*)::int as n, bool_and(member=(select user_id from plan_requests where id=$1)) as correct from test_notifications where kind='seat_next'",[guestB])).rows[0],{n:1,correct:true});
  await a.query("set test.admin='yes'");
  assert.equal((await approve(a,guestB,ref)).outcome,'approved');
  const passB=await token(guestB);
  assert.ok(passB);
  assert.equal((await a.query('select public.resolve_door_token($1) as id',[passB])).rows[0].id,guestB);
  assert.equal(await token(guestC),null);
  // A committed cancellation wins even when the admin approval overlaps it.
  await event('race-cancel',2);
  const competing=await request('race-cancel',1);
  await a.query('begin');
  await a.query("update plan_requests set status='cancelled' where id=$1",[competing]);
  const racing=approve(b,competing,'race-cancel');
  try {
    let blocked=false;
    for(let i=0;i<100&&!blocked;i++) {
      blocked=(await watcher.query('select cardinality(pg_blocking_pids($1))>0 as blocked',[secondPid])).rows[0].blocked;
      if(!blocked) await sleep(20);
    }
    assert.ok(blocked);
  } finally { await a.query('commit'); }
  assert.equal((await racing).outcome,'stale');
  assert.equal(await token(competing),null);
  console.log('PASS three guests, FIFO, single promotion notification, old and new door passes, host check-in rejection and overlapping cancellation');
  console.log('PASS concurrent last-seat approvals, whole parties, check-ins, direct writes, capacity edits, stale requests, admin access and FIFO promotion');
} finally {
  for(const c of clients) await c.end();
  if(started) await server.stop();
  await rm(temp,{recursive:true,force:true});
}
