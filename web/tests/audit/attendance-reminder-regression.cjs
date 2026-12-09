// Disposable PostgreSQL. Cron registration and the push transport are recorded locally.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.PGLITE_MODULE);

async function main() {
  const db = new PGlite();
  const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const migration = path.resolve(__dirname, "../../../supabase/migrations/20261209120000_attendance_reminder_pilot.sql");
  const query = async (sql) => (await db.query(sql)).rows;
  const send = async () => (await query("select private.send_due_attendance_reminders() as count"))[0].count;
  const attendance = async (ref = "pilot-1") =>
    (await query(`select public.plan_attendance_pilot('${ref}') as value`))[0].value;

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema private;
      create schema cron;
      create table cron.job(name text, schedule text, command text);
      create function cron.schedule(text,text,text) returns bigint language sql as
        'insert into cron.job values ($1,$2,$3); select 1::bigint';
      create table public.custom_plans (
        id bigint primary key, plan_ref text unique, title text, city_slug text, price_type text,
        status text, is_active boolean, deleted_at timestamptz, starts_at timestamptz
      );
      create table public.users (id uuid primary key, display_name text, is_banned boolean not null default false);
      create table public.user_private (user_id uuid primary key, full_name text);
      create table public.plan_requests (
        id bigint primary key, plan_ref text, user_id uuid, status text, party_size smallint,
        reconfirmed_at timestamptz, unique (plan_ref, user_id)
      );
      create table public.admin_notifications (user_id uuid, kind text, title text, body text, link text, id bigint generated always as identity, read_at timestamptz);
      alter table public.admin_notifications enable row level security;
      grant select on public.admin_notifications to authenticated;
      create function private.current_user_id() returns uuid language sql security definer as
        $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create function private.is_team() returns boolean language sql as
        $$ select coalesce(current_setting('test.viewer', true) = 'admin', false) $$;
      create function private.admin_security_enforced() returns boolean language sql as 'select true';
      create function public.admin_notifications_mark_read(p_ids bigint[] default null) returns void language plpgsql as
        $$ begin null; end $$;
      create policy admin_notif_read on public.admin_notifications for select to authenticated
        using (user_id = private.current_user_id() and (kind='admin_security' or private.is_team()));
      grant usage on schema private to authenticated;
      create table private.push_log (kind text);
      create function private.push_admin_notification() returns trigger language plpgsql as $$
      begin insert into private.push_log values (new.kind); return new; end $$;
      create trigger admin_notifications_push after insert on public.admin_notifications
      for each row execute function private.push_admin_notification();
      create function private.can_manage_plan(text) returns boolean language sql as
        $$ select current_setting('test.viewer', true) = 'admin' and $1 <> 'other-city' $$;
      create function private.is_plan_host(text) returns boolean language sql as
        $$ select current_setting('test.viewer', true) = 'host' and $1 = 'pilot-1' $$;
      insert into public.custom_plans values
        (1, 'pilot-1', 'Boards & Chai', 'ahmedabad', 'free', 'approved', true, null, now() + interval '2 hours'),
        (2, 'pilot-2', 'Crafts', 'ahmedabad', 'free', 'approved', true, null, now() + interval '4 hours'),
        (3, 'pilot-3', 'Run Club', 'gandhinagar', 'free', 'approved', true, null, now() + interval '6 hours'),
        (4, 'later', 'Brunch', 'ahmedabad', 'free', 'approved', true, null, now() + interval '8 hours'),
        (5, 'other-city', 'Dinner', 'jaipur', 'free', 'approved', true, null, now() + interval '1 hour'),
        (6, 'paid', 'Coffee', 'ahmedabad', 'reservation', 'approved', true, null, now() + interval '1 hour'),
        (7, 'hidden', 'Picnic', 'ahmedabad', 'free', 'approved', false, null, now() + interval '1 hour');
      insert into public.users (id, display_name, is_banned) values
        ('${id(1)}', 'Riya', false), ('${id(2)}', 'Dev', false),
        ('${id(3)}', 'Asha', false), ('${id(4)}', 'Aman', false),
        ('${id(5)}', 'Kiran', true), ('${id(6)}', 'Neha', false);
      insert into public.plan_requests values
        (1, 'pilot-1', '${id(1)}', 'approved', 2, null),
        (2, 'pilot-1', '${id(2)}', 'approved', 1, now()),
        (3, 'pilot-1', '${id(3)}', 'pending', 1, null),
        (4, 'pilot-1', '${id(4)}', 'approved', 2, null),
        (5, 'pilot-1', '${id(5)}', 'approved', 1, null),
        (6, 'pilot-1', '${id(6)}', 'pending', 1, null),
        (7, 'pilot-2', '${id(1)}', 'approved', 1, null),
        (8, 'pilot-3', '${id(1)}', 'approved', 1, null),
        (9, 'later', '${id(1)}', 'approved', 1, null),
        (10, 'other-city', '${id(1)}', 'approved', 1, null);
    `);
    await db.exec(fs.readFileSync(migration, "utf8"));
    assert.deepEqual((await query("select plan_ref from private.attendance_pilot_plans order by plan_ref")).map(r => r.plan_ref),
      ["pilot-1", "pilot-2", "pilot-3"]);
    assert.deepEqual(await query("select * from cron.job"), [{
      name: "meetra-attendance-reminders", schedule: "*/5 * * * *", command: "select private.send_due_attendance_reminders()",
    }]);
    console.log("PASS fixed three-event roster and five-minute schedule");
    await db.exec(`
      update public.plan_requests set status = 'cancelled', party_size = 1 where id = 4;
      update public.plan_requests set status = 'cancelled' where id = 6;
      update public.custom_plans set starts_at = now() + interval '2 hours' where id in (3, 4);
      update public.custom_plans set is_active = false where id = 3;
    `);
    assert.equal(await send(), 1);
    assert.equal(await send(), 0);
    const [note] = await query("select * from public.admin_notifications");
    assert.equal(note.user_id, id(1));
    assert.equal(note.link, "/saved/");
    assert.match(note.body, /Boards & Chai starts at .* IST/);
    assert.deepEqual(await query("select * from private.push_log"), []);
    await db.exec("insert into public.admin_notifications (kind) values ('seat_approved')");
    assert.deepEqual(await query("select * from private.push_log"), [{ kind: "seat_approved" }]);
    assert.deepEqual(await query("select status from public.plan_requests where id = 1"), [{ status: "approved" }]);
    console.log("PASS eligibility, deduplication, bell-only delivery and unchanged reservation");
    await db.exec(`
      update public.custom_plans set starts_at = now() + interval '3 hours' where id = 2;
      update public.custom_plans set is_active = true, starts_at = now() - interval '1 minute' where id = 3;
    `);
    assert.equal(await send(), 1);
    assert.equal(await send(), 0);
    await db.exec(`
      insert into public.admin_notifications (kind, user_id) values
        ('team_update', '${id(1)}'), ('attendance_reminder', '${id(2)}');
      set role authenticated; set test.viewer = 'member'; set test.uid = '${id(1)}';
    `);
    assert.equal((await query("select * from public.admin_notifications")).length, 2);
    await db.exec("select public.admin_notifications_mark_read()");
    assert.equal((await query("select * from public.admin_notifications where read_at is not null")).length, 2);
    await db.exec("reset role");
    assert.equal((await query("select * from public.admin_notifications where kind = 'team_update' and read_at is not null")).length, 0);
    console.log("PASS member can read and dismiss only their own reminders with admin security prepared");
    console.log("PASS reminder opens at three hours and stops once the event starts");

    await db.exec("update public.plan_requests set status = 'attended' where id = 5; set role authenticated; set test.viewer = 'admin'");
    assert.deepEqual((await attendance()).map(({ request_id, response, party_size }) => [request_id, response, party_size]),
      [[4, "cancelled", 2], [2, "going", 1], [5, "no_reply", 1], [1, "no_reply", 2]]);
    assert.equal((await attendance()).find(row => row.request_id === 5).status, "attended");
    assert.equal(await attendance("later"), null);
    await db.exec("set test.viewer = 'host'");
    assert.equal((await attendance()).length, 4);
    await assert.rejects(attendance("pilot-2"), /Team or the plan's host only/);
    await db.exec("set test.viewer = 'member'");
    await assert.rejects(attendance(), /Team or the plan's host only/);
    await db.exec("reset role");
    assert.deepEqual(await query(`select
      has_function_privilege('anon','public.plan_attendance_pilot(text)','execute') as anon_allowed,
      has_function_privilege('authenticated','private.send_due_attendance_reminders()','execute') as scheduler_allowed`),
    [{ anon_allowed: false, scheduler_allowed: false }]);
    console.log("PASS response states, cancelled seat count and event-level access");

    await db.exec(`
      update public.plan_requests set reconfirmed_at = now() where id = 4;
      update public.plan_requests set status = 'pending' where id = 4;
      update public.plan_requests set status = 'approved' where id = 4;
      update public.plan_requests set status = 'cancelled' where id = 1;
      update public.plan_requests set status = 'pending' where id = 1;
      update public.plan_requests set status = 'approved' where id = 1;
      set test.viewer = 'admin';
    `);
    assert.equal((await attendance()).find(r => r.request_id === 4).response, "no_reply");
    assert.equal(await send(), 1);
    assert.equal(await send(), 0);
    assert.deepEqual(await query(`select count(*)::int as count from public.admin_notifications
      where kind = 'attendance_reminder' and user_id = '${id(1)}' and body like 'Boards & Chai%'`), [{ count: 1 }]);
    console.log("PASS rebooking clears the old response and keeps one reminder per guest per event");
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
