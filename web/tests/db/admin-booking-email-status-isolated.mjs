import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const migration = new URL('../../../supabase/migrations/20261209110000_admin_booking_email_status.sql', import.meta.url);
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema private;
    create table public.plan_requests (id bigint primary key, plan_ref text);
    create table private.booking_email_outbox (
      id bigint generated always as identity primary key, request_id bigint, kind text, state text,
      created_at timestamptz default now(), claimed_at timestamptz
    );
    create function private.is_team() returns boolean language sql stable as
      'select coalesce(current_setting(''test.team'',true),'''') = ''yes''';
    create function private.can_manage_plan(ref text) returns boolean language sql stable as
      'select ref = current_setting(''test.plan'',true)';
    insert into public.plan_requests values (1, 'allowed'), (2, 'other-city'), (3, 'allowed');
    insert into private.booking_email_outbox(request_id,kind,state) values
      (1, 'requested', 'sent'), (2, 'requested', 'sent'), (3, 'requested', 'sent');
  `);
  await db.exec(await readFile(migration, 'utf8'));
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from public.admin_booking_email_status(array[1]::bigint[])'), /permission denied/);
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from public.admin_booking_email_status(array[1]::bigint[])'), /Team only/);
  await db.exec("reset role; set test.team='yes'; set test.plan='allowed'");
  await db.exec("insert into private.booking_email_outbox(request_id,kind,state) values (1,'confirmed','pending')");
  await db.exec('set role authenticated');
  const query = () => db.query('select * from public.admin_booking_email_status(array[1,2,3]::bigint[]) order by request_id');
  const {rows} = await query();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(({request_id,kind,state}) => [request_id,kind,state]), [[1,'confirmed','pending'],[3,'requested','sent']]);
  assert.ok(rows[0].state_changed_at instanceof Date);
  assert.equal(rows[1].state_changed_at, null);
  await db.exec("reset role; update private.booking_email_outbox set state='sent' where request_id=1 and kind='confirmed'; set role authenticated;");
  const updated=(await query()).rows[0];
  assert.equal(updated.state,'sent');
  assert.ok(updated.state_changed_at >= rows[0].state_changed_at);
  assert.deepEqual(Object.keys(updated), ['request_id','kind','state','state_changed_at']);
  console.log('PASS latest email status, real timestamps, historical timestamps, team and event authorization');
} finally {
  await db.close();
}
