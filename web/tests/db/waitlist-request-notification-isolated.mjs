import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
try {
  await db.exec(`
    create schema private;
    create table public.plan_requests (id int primary key, user_id uuid not null, plan_ref text not null, status text not null, party_size int, icebreaker text);
    create table public.notices (id int generated always as identity, recipient uuid, kind text, title text, message text, href text);
    create function private.plan_title(p text) returns text language sql as 'select p';
    create function private.notify(u uuid,k text,t text,m text,h text) returns void language sql as 'insert into public.notices(recipient,kind,title,message,href) values(u,k,t,m,h)';
  `);
  const base = new URL('../../../supabase/migrations/20261128080000_request_again_notification.sql', import.meta.url);
  const update = new URL('../../../supabase/migrations/20261210190000_waitlist_request_notification.sql', import.meta.url);
  await db.exec(await readFile(base,'utf8'));
  await db.exec(await readFile(update,'utf8'));
  const member = '00000000-0000-4000-8000-000000000001';
  await db.query("insert into public.plan_requests values (1,$1,'Meetup','pending',1,'Hello'), (2,$1,'Full meetup','waitlisted',1,'Hello')",[member]);
  let notices = (await db.query('select * from public.notices order by id')).rows;
  assert.deepEqual(notices.map(x=>x.kind),['seat_requested','seat_waitlisted']);
  for (const n of notices) { assert.match(n.message,/not confirmed/i); assert.match(n.message,/Spam, Junk or Promotions/); assert.equal(n.recipient,member); }
  await db.exec("update public.plan_requests set status='cancelled' where id=1; update public.plan_requests set status='pending' where id=1; update public.plan_requests set status='pending' where id=1; update public.plan_requests set icebreaker='Changed' where id=1; update public.plan_requests set status='approved' where id=1");
  notices = (await db.query('select * from public.notices order by id')).rows;
  assert.deepEqual(notices.map(x=>x.kind),['seat_requested','seat_waitlisted','seat_requested','seat_updated']);
  assert.deepEqual((await db.query('select status from public.plan_requests order by id')).rows.map(x=>x.status),['approved','waitlisted']);
  console.log('PASS initial pending/capacity waitlist, cancelled re-request, same-state dedup, edit, approval status preserved');
} finally { await db.close(); }
