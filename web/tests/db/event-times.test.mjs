// Event times: admins and hosts can create or move an event to any future time (even minutes away) and pick any
// booking close time up to the start; nothing is forced to 4 hours. Requests stop once the close time passes.
// Runs against the real database inside ONE transaction that is always ROLLED BACK. Run: npm run test:event-times
import fs from "node:fs"; import path from "node:path"; import pg from "pg"; import { randomUUID } from "node:crypto";

import { guard, liveConfig } from "../seed/seed.mjs";
guard(liveConfig().url);
const root = path.resolve(import.meta.dirname, "../../..");
const pw = fs.readFileSync(`${root}/.secrets/staging-supabase.env`, "utf8").trim().replace(/^SUPABASE_DB_PASSWORD=/, "");
const u = new URL(fs.readFileSync(`${root}/supabase/.temp/pooler-url`, "utf8").trim());
const c = new pg.Client({ host: u.hostname, port: +u.port, user: decodeURIComponent(u.username), password: pw, database: "postgres", ssl: { rejectUnauthorized: false } });

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  ✓", name); } else { fail++; fails.push(name); console.log("  ✗", name, extra); } };
const q1 = async (sql, p) => (await c.query(sql, p)).rows[0];
const VS = ["20261205090000_event_times_flexible"];

await c.connect();
await c.query("begin");
try {
  for (const V of VS) if (!(await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [V.slice(0, 14)])).rows.length) {
    let f = `${root}/supabase/migrations/${V}.sql`;
    if (!fs.existsSync(f) && process.env.MIGRATION_DRAFT_DIR) f = `${process.env.MIGRATION_DRAFT_DIR}/${V}.sql`;   // dry run of a migration still waiting for approval
    if (fs.existsSync(f)) { await c.query(fs.readFileSync(f, "utf8")); console.log(`  (migration ${V} applied inside this rolled-back transaction: dry run)`); }
    else console.log(`  (migration ${V} not written yet: testing the database as it is today)`);
  }
  const city = (await q1("select slug from public.cities where is_live order by slug limit 1")).slug;
  const before = await q1("select count(*) n, count(*) filter (where booking_closes_at = starts_at - interval '4 hours') d4, md5(string_agg(id || ':' || booking_closes_at::text, ',' order by id)) h from public.custom_plans");
  let n = 0;
  // every insert goes through the same rules trigger that admin and host saves use
  const mk = async (startMin, closeMin, status = "draft") => {
    await c.query("savepoint e");
    try {
      const r = await q1(`insert into public.custom_plans (city_slug, title, category, area, starts_at, ends_at, booking_closes_at, status, is_active)
        values ($1, $2, 'games', 'Test area', now() + make_interval(mins => $3), now() + make_interval(mins => $3 + 120),
          case when $4::int is null then null else now() + make_interval(mins => $4::int) end, $5, true)
        returning id, plan_ref, starts_at, booking_closes_at`, [city, `DB test event times ${++n}`, startMin, closeMin, status]);
      await c.query("release savepoint e"); return { ok: true, row: r };
    } catch (e) { await c.query("rollback to savepoint e"); return { ok: false, err: e.message }; }
  };
  const upd = async (id, sql) => {
    await c.query("savepoint u");
    try { await c.query(`update public.custom_plans set ${sql} where id = $1`, [id]); await c.query("release savepoint u"); return { ok: true }; }
    catch (e) { await c.query("rollback to savepoint u"); return { ok: false, err: e.message }; }
  };
  const row = (id) => q1("select starts_at, booking_closes_at, title from public.custom_plans where id = $1", [id]);

  // 1. creating close to the start
  let r = await mk(30, null);
  ok("an event starting in 30 minutes can be created (no close time given)", r.ok, r.err);
  ok("…with no close time, bookings stay open until the start (not 4 hours before)", r.ok && +new Date(r.row.booking_closes_at) === +new Date(r.row.starts_at), JSON.stringify(r.row));
  r = await mk(10, 5);
  ok("an event 10 minutes away with bookings closing in 5 minutes", r.ok, r.err);
  r = await mk(180, 170);
  ok("bookings may close 10 minutes before the start", r.ok, r.err);
  r = await mk(180, 180);
  ok("bookings may close exactly at the start", r.ok, r.err);
  r = await mk(3 * 1440, 60);
  ok("bookings may close days before the start", r.ok, r.err);
  // 2. clear refusals
  r = await mk(120, 130);
  ok("refused: bookings closing after the start", !r.ok && /before|after the start|start/i.test(r.err), r.err);
  r = await mk(-5, null);
  ok("refused: a start in the past", !r.ok && /past/i.test(r.err), r.err);
  r = await mk(120, -5);
  ok("refused: setting a close time that has already passed", !r.ok && /past/i.test(r.err), r.err);

  // 3. editing
  const e1 = (await mk(5 * 1440, null)).row;
  r = await upd(e1.id, "starts_at = now() + interval '20 minutes', ends_at = now() + interval '2 hours', booking_closes_at = now() + interval '15 minutes'");
  ok("editing: move an event to 20 minutes from now with bookings closing in 15", r.ok, r.err);
  r = await upd(e1.id, "booking_closes_at = starts_at - interval '1 minute'");
  ok("editing: change only the close time (1 minute before the start)", r.ok, r.err);
  r = await upd(e1.id, "booking_closes_at = null");
  ok("editing: clearing the close time keeps bookings open until the start", r.ok && +((await row(e1.id)).booking_closes_at) === +((await row(e1.id)).starts_at), r.err);
  const e2 = (await mk(600, 300)).row;
  r = await upd(e2.id, "starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day'");
  ok("editing: moving the start keeps the close time the host chose", r.ok && +((await row(e2.id)).booking_closes_at) === +new Date(e2.booking_closes_at), r.err);
  r = await upd(e2.id, "starts_at = booking_closes_at - interval '1 hour', ends_at = booking_closes_at + interval '1 hour'");
  ok("refused with a message: moving the start before the close time", !r.ok && /start/i.test(r.err), r.err);
  // an event whose close time has passed (set without the trigger, like an old record)
  const e3 = (await mk(600, 300)).row;
  await c.query("set local session_replication_role = replica");
  await c.query("update public.custom_plans set booking_closes_at = now() - interval '1 minute' where id = $1", [e3.id]);
  await c.query("set local session_replication_role = origin");
  r = await upd(e3.id, "title = 'DB test event times renamed'");
  ok("editing other details of an event whose bookings already closed still works", r.ok, r.err);
  r = await upd(e3.id, "starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour'");
  ok("moving its start (close time untouched) still works", r.ok, r.err);

  // 4. booking availability
  const a1 = (await mk(30, null, "approved")).row;
  ok("an approved event 30 minutes away is open for requests", a1 && (await q1("select private.plan_open($1) o", [a1.plan_ref])).o === true);
  ok("…and its price check says open", a1 && (await q1("select (private.plan_price($1)).* ", [a1.plan_ref]))?.open_ok === true);
  const a2 = (await mk(600, 300, "approved")).row;
  await c.query("set local session_replication_role = replica");
  await c.query("update public.custom_plans set booking_closes_at = now() - interval '1 minute' where id = $1", [a2.id]);
  await c.query("set local session_replication_role = origin");
  ok("once the close time has passed, requests stop", (await q1("select private.plan_open($1) o", [a2.plan_ref])).o === false);
  await c.query("set local session_replication_role = replica");
  await c.query("update public.custom_plans set booking_closes_at = null, starts_at = now() - interval '5 minutes', ends_at = now() + interval '1 hour' where id = $1", [a2.id]);
  await c.query("set local session_replication_role = origin");
  ok("an event that has started (no close time saved) takes no new requests", (await q1("select private.plan_open($1) o", [a2.plan_ref])).o === false);

  // 5. existing records untouched by the migration
  const after = await q1("select count(*) n, count(*) filter (where booking_closes_at = starts_at - interval '4 hours') d4, md5(string_agg(id || ':' || booking_closes_at::text, ',' order by id)) h from public.custom_plans where title not like 'DB test event times%'");
  ok("existing events keep their saved close times", after.n === before.n && after.d4 === before.d4 && after.h === before.h, JSON.stringify([before, after]));
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nEvent times suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
