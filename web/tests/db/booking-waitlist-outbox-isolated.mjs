import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth; create schema cron; create schema net;
    create table private.app_settings(key text, value text);
    insert into private.app_settings values ('booking_email_relay_enabled','true');
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create table public.users(id uuid primary key,auth_id uuid,is_banned boolean default false);
    create table public.plan_requests(id bigint primary key,plan_ref text,user_id uuid,status text,paid_at timestamptz);
    create function private.plan_price(p text) returns table(price integer,price_type text) language sql as 'select case when p=''paid'' then 199 else 0 end, case when p=''paid'' then ''per person'' else ''free'' end';
    create function private.plan_title(p text) returns text language sql as 'select p';
    create function private.clean_email(p text) returns text language sql as 'select trim(p)';
    create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
  `);
  await db.exec(await readFile(new URL('../../../supabase/migrations/20261208223000_booking_email_outbox.sql',import.meta.url),'utf8'));
  const user='00000000-0000-4000-8000-000000000001';
  await db.query("insert into auth.users values ($1,'test@example.invalid',now())",[user]);
  await db.query("insert into public.users values ($1,$1,false)",[user]);
  await db.query("insert into plan_requests values (1,'free',$1,'pending',null),(2,'paid',$1,'waitlisted',null),(3,'paid',$1,'pending',null)",[user]);
  const queue=async()=> (await db.query('select id,request_id,kind,state from private.booking_email_outbox order by id')).rows;
  assert.deepEqual((await queue()).map(x=>x.kind),['requested','waitlisted','requested']);
  await db.exec("update plan_requests set status='pending' where id=1");
  assert.equal((await queue()).length,3);
  // Claims are service-role-only; a second claim cannot duplicate a sending job.
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from public.claim_booking_emails()'),/permission denied/);
  await db.exec('reset role; set role service_role');
  const jobs=(await db.query('select * from public.claim_booking_emails()')).rows;
  assert.equal(jobs.length,3);
  assert.equal((await db.query('select * from public.claim_booking_emails()')).rows.length,0);
  for(const job of jobs) {
    assert.equal((await db.query("select public.finish_booking_email($1,$2,'accepted') as ok",[job.id,job.token])).rows[0].ok,true);
    assert.equal((await db.query("select public.finish_booking_email($1,$2,'accepted') as ok",[job.id,job.token])).rows[0].ok,false);
  }
  await db.exec("reset role; update plan_requests set status='approved' where id in (1,3); update plan_requests set paid_at=now() where id=3");
  const q=await queue();
  assert.deepEqual(q.slice(3).map(x=>[x.kind,x.state]),[['confirmed','pending'],['payment_pending','skipped'],['confirmed','pending']]);
  // A cancelled request may be requested again, without sending a stale cancellation.
  await db.exec("update plan_requests set status='cancelled' where id=2; update plan_requests set status='pending' where id=2");
  assert.deepEqual((await queue()).slice(-2).map(x=>[x.kind,x.state]),[['cancelled','skipped'],['requested','pending']]);
  console.log('PASS existing outbox queues first request and capacity waitlist, deduplicates claims, preserves paid/free approval and re-request');
} finally { await db.close(); }
