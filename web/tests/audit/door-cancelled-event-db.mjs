// PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node web/tests/audit/door-cancelled-event-db.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
const guest = "aaaaaaaa-0000-4000-8000-000000000001";
const host = "aaaaaaaa-0000-4000-8000-000000000002";

const migration = name => readFile(new URL(`../../../supabase/migrations/${name}`, import.meta.url), "utf8");
const queryAs = async (person, sql, params = []) => {
  await db.query("select set_config('doors.actor', $1, false)", [person]);
  await db.exec("set role authenticated");
  try {
    return (await db.query(sql, params)).rows[0];
  } finally {
    await db.exec("reset role");
  }
};

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema private;
    create table public.users(id uuid primary key, display_name text, avatar_url text);
    create table public.custom_plans(
      plan_ref text primary key, status text, deleted_at timestamptz, price_type text, price int
    );
    create table public.plan_requests(
      id bigint primary key, user_id uuid, plan_ref text, status text, refund_status text,
      paid_at timestamptz, checked_in_at timestamptz, checked_in_by uuid, party_size smallint
    );
    create function private.current_user_id() returns uuid language sql stable as
      $$select current_setting('doors.actor')::uuid$$;
    create function private.can_manage_plan(text) returns boolean language sql stable as $$select false$$;
    create function private.is_plan_host(text) returns boolean language sql stable as
      $$select private.current_user_id() = '${host}'::uuid and $1 in ('own-free', 'own-unpaid')$$;
    insert into public.users values ('${guest}', 'QA guest', null);
    insert into public.custom_plans values ('own-free', 'approved', null, 'free', 0),
      ('own-unpaid', 'approved', null, 'reservation', 100);
    insert into public.plan_requests(id, user_id, plan_ref, status, party_size)
      values (1, '${guest}', 'own-free', 'approved', 1), (2, '${guest}', 'own-free', 'approved', 1),
      (3, '${guest}', 'own-unpaid', 'approved', 1);
  `);
  await db.exec(await migration("20261206010000_door_pass_integrity.sql"));

  const { token } = await queryAs(guest, "select public.my_door_token(1) token");
  const { token: checkedInToken } = await queryAs(guest, "select public.my_door_token(2) token");
  assert.ok(token && checkedInToken);
  assert.equal((await queryAs(host, "select status from public.admin_check_in(2, 'own-free')")).status, "attended");

  await db.exec(await migration("20261210020000_cancelled_event_door_pass.sql"));
  assert.equal(Number((await queryAs(host, "select public.resolve_door_token($1) id", [token])).id), 1);
  assert.equal((await queryAs(guest, "select public.my_door_token(3) token")).token, null);

  // Cancel the meetup with existing guest records still approved or attended.
  await db.exec("update public.custom_plans set status = 'cancelled' where plan_ref = 'own-free'");
  for (const oldToken of [token, checkedInToken]) {
    assert.equal((await queryAs(host, "select public.resolve_door_token($1) id", [oldToken])).id, null);
  }
  assert.equal((await queryAs(guest, "select public.my_door_token(1) token")).token, null);
  await assert.rejects(queryAs(host, "select * from public.admin_check_in(1, 'own-free')"), /Check payment and event status/);
  await assert.rejects(queryAs(host, "select * from public.admin_check_in(2, 'own-free')"), /Check payment and event status/);
  assert.equal((await db.query("select status from public.plan_requests where id=1")).rows[0].status, "approved");

  // Allow an audit correction to remove a check-in even after the meetup is cancelled.
  assert.equal((await queryAs(host, "select status from public.admin_check_in(2, 'own-free', true)")).status, "approved");
  console.log("PASS: approved meetup QR remains valid; cancelled meetup rejects issuance, old QR and manual check-in; undo still works");
} finally {
  await db.close();
}
