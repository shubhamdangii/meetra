// Role & rule tests that run against the real database inside ONE transaction that is always ROLLED BACK.
// Needs: ../.secrets/staging-supabase.env (SUPABASE_DB_PASSWORD) and ../supabase/.temp/pooler-url (both git-ignored).
// Run: npm run test:db
import fs from "node:fs"; import path from "node:path"; import pg from "pg";

import { guard, liveConfig } from "../seed/seed.mjs";
guard(liveConfig().url);
const root = path.resolve(import.meta.dirname, "../../..");
const pw = fs.readFileSync(`${root}/.secrets/staging-supabase.env`, "utf8").trim().replace(/^SUPABASE_DB_PASSWORD=/, "");
const u = new URL(fs.readFileSync(`${root}/supabase/.temp/pooler-url`, "utf8").trim());
const c = new pg.Client({ host: u.hostname, port: +u.port, user: decodeURIComponent(u.username), password: pw, database: "postgres", ssl: { rejectUnauthorized: false } });

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  ✓", name); } else { fail++; fails.push(name); console.log("  ✗", name, extra); } };
const q1 = async (sql, p) => (await c.query(sql, p)).rows[0];
/** Run sql as a role (auth id) or 'anon'; returns {ok,row,err}. Each call is isolated by a savepoint. */
async function as(who, sql, p = []) {
  await c.query("savepoint s");
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who === "anon" ? { role: "anon" } : { sub: who, role: "authenticated" })]);
    await c.query(`set local role ${who === "anon" ? "anon" : "authenticated"}`);
    const r = await c.query(sql, p);
    await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); await c.query("release savepoint s");
    return { ok: true, rows: r.rows, row: r.rows[0] };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message }; }
}
const istDate = (d) => new Date(d.getTime() + 5.5 * 36e5).toISOString().slice(0, 10).replace(/-/g, "");
const iso = (h) => new Date(Date.now() + h * 36e5).toISOString();

await c.connect();
await c.query("begin");
try {
  // The two main admins are read from the database (no emails in this public repo). Everyone else is created here,
  // inside the transaction that is rolled back at the end, so nothing is left on live.
  const admins = (await c.query("select au.id auth, u.id uid from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) join public.users u on u.auth_id = au.id order by au.created_at")).rows;
  if (admins.length < 2) throw new Error("needs the 2 main admins on the database");
  const [A, B] = admins;
  const tag = Date.now().toString(36);
  const mkUser = async (name) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let u = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!u) u = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    return { auth: a.id, uid: u.id, email: `db-test-${name}-${tag}@example.invalid` };
  };
  const mkHost = async (who) => (await q1("insert into public.host_profiles (name, city_slug, user_id, status) values ($1, 'ahmedabad', $2, 'active') returning id", [who === H ? "Test host" : "Test sub-host", who.uid])).id;
  const SUB = await mkUser("subadmin"), H = await mkUser("host"), M = await mkUser("member");
  await c.query("insert into public.city_admins (city_slug, user_id) values ('ahmedabad', $1)", [SUB.uid]);   // Ahmedabad sub-admin
  const H_ID = await mkHost(H), SUB_HOST = await mkHost(SUB);

  // QA events: one open, one closed (deadline passed, not started), one already started
  const mk = async (title, startH, closesH, host = null) => {
    const r = await q1(`insert into public.custom_plans (city_slug, title, category, starts_at, ends_at, booking_closes_at, area, price, price_type, seats, status, host_id, starts_on, time_label)
      values ('ahmedabad', $1, 'games', now() + make_interval(hours => $2), now() + make_interval(hours => $2 + 2), now() + make_interval(hours => $3), 'QA area', 0, 'free', 4, 'approved', $4, current_date, 'tbd') returning id, plan_ref`, [title, startH, closesH, host]);
    return r;
  };
  await c.query("set local session_replication_role = replica");   // insert past/closed rows directly (rules would refuse)
  const OPEN = await mk("QA_open", 48, 40, H_ID), CLOSED = await mk("QA_closed", 3, -1, H_ID), STARTED = await mk("QA_started", -2, -6, SUB_HOST);
  await c.query("update public.custom_plans set plan_ref = 'x' || id || '-ahmedabad-' || to_char((starts_at at time zone 'Asia/Kolkata')::date, 'YYYYMMDD') where title like 'QA\\_%'");
  const ref = async (r) => (await q1("select plan_ref from public.custom_plans where id = $1", [r.id])).plan_ref;
  OPEN.plan_ref = await ref(OPEN); CLOSED.plan_ref = await ref(CLOSED); STARTED.plan_ref = await ref(STARTED);
  await c.query("insert into public.plan_requests (plan_ref, user_id, status, party_size, icebreaker) values ($1, $2, 'pending', 1, 'QA_pending_started')", [STARTED.plan_ref, M.uid]);
  await c.query("delete from public.hidden_templates where key = 'salsa'");   // the tests use the Salsa example plan; admins may switch it off on live (rolled back)
  await c.query("set local session_replication_role = origin");

  console.log("\nPoint 3 · requests stop at the booking cutoff (server-side)");
  ok("member can request an open event", (await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null returning id", [OPEN.plan_ref, M.uid])).ok);
  let r = await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null", [CLOSED.plan_ref, M.uid]);
  ok("member blocked after the booking deadline", !r.ok && /no longer accepting|closed at|already happened/.test(r.err), r.err);
  r = await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null", [`salsa-ahmedabad-${istDate(new Date(Date.now() - 2 * 864e5))}`, M.uid]);
  ok("member blocked on a past example plan", !r.ok && /no longer accepting|closed at|already happened/.test(r.err), r.err);
  r = await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null returning id", [`salsa-ahmedabad-${istDate(new Date(Date.now() + 7 * 864e5))}`, M.uid]);
  ok("member can request a future example plan", r.ok, r.err);
  const pp = await q1("select open_ok from private.plan_price($1)", [CLOSED.plan_ref]);
  ok("payments refuse an order for a closed plan (open_ok=false)", pp.open_ok === false);

  console.log("\nPoint 1 · undecided requests close when the plan starts");
  const n = (await q1("select private.expire_requests() n")).n;
  const lapsed = await q1("select status, auto_closed_at from public.plan_requests where plan_ref = $1 and user_id = $2", [STARTED.plan_ref, M.uid]);
  ok("expire job closed the pending request on a started plan", n >= 1 && lapsed.status === "declined" && !!lapsed.auto_closed_at, JSON.stringify(lapsed));
  const stillOpen = await q1("select status from public.plan_requests where plan_ref = $1 and user_id = $2", [OPEN.plan_ref, M.uid]);
  ok("…but left the open plan's request pending", stillOpen.status === "pending");
  ok("expire job is scheduled every 15 minutes", !!(await q1("select 1 x from cron.job where jobname = 'meetra-expire-requests' and schedule = '*/15 * * * *'")));

  console.log("\nPoint 13 · each date is its own event");
  const d1 = `salsa-ahmedabad-${istDate(new Date(Date.now() + 7 * 864e5))}`, d2 = `salsa-ahmedabad-${istDate(new Date(Date.now() + 14 * 864e5))}`;
  await c.query("update public.plan_requests set status = 'declined' where plan_ref = $1 and user_id = $2", [d1, M.uid]);
  r = await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null returning id", [d2, M.uid]);
  ok("a decline on one date doesn't block the next date", r.ok, r.err);

  console.log("\nPermissions · members");
  r = await as(M.auth, "update public.plan_requests set status = 'approved' where plan_ref = $1 and user_id = $2", [OPEN.plan_ref, M.uid]);
  ok("member can't approve their own request", !r.ok && /Only the (meetra|minglos) team/.test(r.err), r.err);
  r = await as(M.auth, "select count(*)::int n from public.plan_requests where user_id <> $1", [M.uid]);
  ok("member sees no one else's requests", r.ok && r.row.n === 0);
  r = await as(M.auth, "select * from public.event_locations"); ok("member can't read exact locations", !r.ok);
  r = await as(M.auth, "select public.admin_all_requests(null, null)"); ok("member can't open admin seat list", !r.ok);
  r = await as(M.auth, "select public.admin_events()"); ok("member can't open admin events", !r.ok);
  r = await as(M.auth, "select public.host_guest_list($1)", [OPEN.plan_ref]); ok("member can't open a host's guest list", !r.ok);
  r = await as(M.auth, "select public.add_event_image('Boards & Chai', 'https://x.supabase.co/storage/v1/object/public/event-media/a.jpg')"); ok("member can't add event photos", !r.ok);

  console.log("\nPermissions · logged-out visitors");
  r = await as("anon", "select count(*)::int n from public.plan_requests"); ok("visitor can't read seat requests", !r.ok || r.row.n === 0);
  r = await as("anon", "select public.admin_partner_leads()"); ok("visitor can't read brand/venue leads", !r.ok);
  r = await as("anon", "select public.plan_attendees($1) a", [OPEN.plan_ref]);
  ok("visitor sees who's coming as count + photos only", r.ok && Object.keys(r.row.a).every((k) => ["count", "people", "solo", "first_timers", "returning", "verified", "photos"].includes(k)));
  r = await as("anon", "select public.my_event_location($1)", [OPEN.plan_ref]); ok("visitor can't get an exact location", !r.ok);

  console.log("\nPermissions · hosts");
  r = await as(H.auth, "select count(*)::int n from public.host_guest_list($1)", [OPEN.plan_ref]); ok("host opens their own guest list", r.ok, r.err);
  r = await as(H.auth, "select public.host_guest_list($1)", [STARTED.plan_ref]); ok("host can't open another host's guest list", !r.ok);
  r = await as(H.auth, "update public.plan_requests set status = 'approved' where plan_ref = $1", [OPEN.plan_ref]);
  ok("host can't approve seats (team only)", !r.ok || (await q1("select status from public.plan_requests where plan_ref = $1 and user_id = $2", [OPEN.plan_ref, M.uid])).status === "pending");
  r = await as(H.auth, "select count(*)::int n from public.event_extras(null) where id = $1", [STARTED.id]); ok("host doesn't see another host's event details", r.ok && r.row.n === 0);
  r = await as(H.auth, "select public.admin_events()"); ok("host can't open admin events", !r.ok);
  r = await as(H.auth, "insert into public.host_applications (city_slug, plan_title, category, plan_id) select 'ahmedabad', 'QA_x', 'games', $1::bigint", [OPEN.id]);
  ok("existing host can't apply to be a host again", !r.ok && /already a (meetra|minglos) host/.test(r.err), r.err);

  console.log("\nPermissions · sub-admin (city team)");
  if (+(await q1("select count(*) n from public.city_admins where user_id = $1", [SUB.uid])).n > 0) {
    r = await as(SUB.auth, "select count(*)::int n from public.admin_all_requests(null, null) where city_slug <> 'ahmedabad'"); ok("sub-admin sees only their city's seat requests", r.ok && r.row.n === 0, r.err);
  } else console.log("  - skipped: sub-admin sees only their city's seat requests (no city admin on live since the 29 Nov clean-up)");
  r = await as(SUB.auth, "select public.admin_save_event_draft(null, '{}'::jsonb)"); ok("sub-admin can't create events (main admins only)", !r.ok && /Main admins only/.test(r.err), r.err);
  r = await as(SUB.auth, "select public.admin_partner_leads()"); ok("sub-admin can't read brand/venue leads", !r.ok);

  console.log("\nMain admins are independent (30 Nov): one admin's change is live at once, the other only gets an FYI");
  const draft = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_draft", city_slug: "ahmedabad", category: "games", starts_at: iso(72), ends_at: iso(74), area: "QA", price: 0, price_type: "free", seats: 6 })]);
  ok("admin saves an event draft", draft.ok, draft.err);
  const req = await as(A.auth, "select public.admin_submit_request('event','create',$1,null,'QA') v", [draft.row?.v]);
  ok("admin publishes the event", req.ok, req.err);
  const rq = await q1("select id, status, checker_id, maker_id from public.admin_requests where req_no = $1", [req.row?.v]);
  ok("…it is live at once (no waiting for the other admin)", rq?.status === "approved" && (await q1("select status from public.custom_plans where id = $1", [draft.row?.v]))?.status === "approved", JSON.stringify(rq));
  ok("…the record says the same admin made and approved it", rq?.checker_id === rq?.maker_id);
  const fyi = await q1("select kind, title from public.admin_notifications where user_id = $1 and link like '%' || $2 || '%' order by id desc limit 1", [B.uid, req.row?.v]);
  ok("…the other admin gets an FYI, not an approval request", fyi?.kind === "info", JSON.stringify(fyi));
  ok("…the maker gets no notification about their own change", +(await q1("select count(*) n from public.admin_notifications where user_id = $1 and link like '%' || $2 || '%'", [A.uid, req.row?.v])).n === 0);
  ok("…the FYI names the event, not a request code", /QA_draft/.test(fyi?.title ?? "") && !/REQ-/.test(fyi?.title ?? ""), fyi?.title);
  const upd = await as(A.auth, "select public.admin_submit_request('event','update',$1,$2::jsonb,'QA') v", [draft.row?.v, JSON.stringify({ area: "QA moved" })]);
  ok("a change to a live event is applied at once", upd.ok && (await q1("select area from public.custom_plans where id = $1", [draft.row?.v]))?.area === "QA moved", upd.err);
  const past = await as(A.auth, "select public.admin_submit_request('event','update',$1,$2::jsonb,'QA') v", [draft.row?.v, JSON.stringify({ starts_at: iso(-3), ends_at: iso(-1) })]);
  ok("a start time in the past is still refused", !past.ok, past.err);
  const pay = await q1("select id from public.payments where status in ('paid','partially_refunded') and rzp_payment_id is not null and paid_at is not null order by id limit 1");
  if (pay) {
    const ref = await as(A.auth, "select public.admin_start_refund($1, 100, 'QA refund test') v", [pay.id]);
    const rr = await q1("select r.status rq, f.status rf from public.admin_requests r join public.refunds f on f.admin_request_id = r.id where r.req_no = $1", [ref.row?.v]);
    ok("one admin starts a refund and it goes to Razorpay at once (processing)", ref.ok && rr?.rq === "approved" && rr?.rf === "processing", ref.err || JSON.stringify(rr));
  } else console.log("  - skipped: refund test (no captured payment on live)");

  console.log("\nHost access · admin-made host gets the host desk; a removed host loses it (bugs of 2 Dec)");
  const meHost = async (who) => (await as(who.auth, "select public.my_host() v")).row?.v ?? null;
  // A) member already exists, admin adds a host with that member's email
  const X = await mkUser("joiner");
  let hr = await as(A.auth, "select public.admin_submit_request('host','create',null,$1::jsonb,'QA') v", [JSON.stringify({ name: "Joiner Host", city_slug: "ahmedabad", email: X.email })]);
  ok("admin adds a host by email", hr.ok, hr.err);
  ok("…the member with that email is a host right away (host desk)", (await meHost(X))?.status === "active", JSON.stringify(await meHost(X)));
  // A) host added first, the person signs up later with that email
  const lateEmail = `db-test-late-${tag}@example.invalid`;
  hr = await as(A.auth, "select public.admin_submit_request('host','create',null,$1::jsonb,'QA') v", [JSON.stringify({ name: "Late Host", city_slug: "ahmedabad", email: lateEmail })]);
  const lateA = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', '{}', now(), now()) returning id`, [lateEmail]);
  let lateU = await q1("select id from public.users where auth_id = $1", [lateA.id]);
  if (!lateU) lateU = await q1("insert into public.users (auth_id, display_name) values ($1, 'Late') returning id", [lateA.id]);
  ok("…a person who signs up later with that email is a host too", (await meHost({ auth: lateA.id }))?.status === "active");
  // B) removing / deactivating a host takes the host desk away, and closes their approved application
  const xHost = (await q1("select id from public.host_profiles where user_id = $1 and deleted_at is null", [X.uid])).id;
  await c.query("insert into public.host_applications (user_id, city_slug, plan_title, category, status, new_event) values ($1, 'ahmedabad', 'QA_old_app', 'games', 'approved', '{}'::jsonb)", [X.uid]);
  hr = await as(A.auth, "select public.admin_submit_request('host','deactivate',$1,'{}'::jsonb,'QA')", [xHost]);
  ok("a deactivated host is paused: shown as inactive, no host features", hr.ok && (await meHost(X))?.status === "inactive" && (await as(X.auth, "select private.my_host_id() v")).row?.v == null, hr.err);
  hr = await as(A.auth, "select public.admin_submit_request('host','delete',$1,'{}'::jsonb,'QA')", [xHost]);
  ok("a removed host no longer gets the host desk", hr.ok && (await meHost(X)) === null, hr.err);
  ok("…and their application is no longer 'approved'", (await q1("select status from public.host_applications where user_id = $1 and plan_title = 'QA_old_app'", [X.uid]))?.status === "rejected");

  console.log("\nBulk active / inactive · events with bookings are never switched off; per-event history");
  const mkLive = async (title, h) => { const d = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title, city_slug: "ahmedabad", category: "games", starts_at: iso(h), ends_at: iso(h + 2), area: "QA", price: 0, price_type: "free", seats: 6 })]);
    await as(A.auth, "select public.admin_submit_request('event','create',$1,null,'QA')", [d.row?.v]); return d.row?.v; };
  const BX = await mkLive("QA_bulk_free", 150), BY = await mkLive("QA_bulk_booked", 152);
  const byRef = (await q1("select plan_ref from public.custom_plans where id = $1", [BY])).plan_ref;
  await c.query("insert into public.plan_requests (plan_ref, user_id, status, party_size) values ($1, $2, 'pending', 2)", [byRef, M.uid]);
  r = await as(H.auth, "select public.admin_bulk_set_active($1::bigint[], false, 'QA') v", [[BX, BY]]); ok("a host can't bulk switch events", !r.ok, r.err);
  r = await as(A.auth, "select public.admin_bulk_set_active($1::bigint[], false, 'QA') v", [[BX, BY]]);
  ok("bulk inactive: the event without bookings is switched off", r.ok && r.row.v.changed.map(String).includes(String(BX)) && (await q1("select is_active from public.custom_plans where id = $1", [BX])).is_active === false, r.err || JSON.stringify(r.row?.v));
  const blk = r.row?.v.blocked?.[0];
  ok("…the event with a booking is refused and reported (name, seats, date)", blk && String(blk.id) === String(BY) && blk.title === "QA_bulk_booked" && blk.waiting === 2 && !!blk.starts_at && (await q1("select is_active from public.custom_plans where id = $1", [BY])).is_active === true, JSON.stringify(blk));
  ok("…and its seat request is untouched", (await q1("select status from public.plan_requests where plan_ref = $1", [byRef])).status === "pending");
  r = await as(B.auth, "select public.admin_bulk_set_active($1::bigint[], true, null) v", [[BX]]); ok("the other admin switches it back on alone", r.ok && (await q1("select is_active from public.custom_plans where id = $1", [BX])).is_active === true, r.err);
  r = await as(A.auth, "select * from public.admin_event_history($1)", [BX]);
  ok("event history: created, deactivated, activated, each with who and when", r.ok && ["created", "deactivated", "activated"].every((a) => r.rows.some((x) => x.action === a && x.who && x.at)), r.err || JSON.stringify(r.rows?.map((x) => [x.action, x.who])));
  r = await as(M.auth, "select * from public.admin_event_history($1)", [BX]); ok("a member can't read event history", !r.ok, r.err);

  console.log("\nSeat requests · FIFO waiting list, approve/decline only, expired requests are locked (2 Dec)");
  const two = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_two_seats", city_slug: "ahmedabad", category: "games", starts_at: iso(160), ends_at: iso(162), area: "QA", price: 0, price_type: "free", seats: 2 })]);
  await as(A.auth, "select public.admin_submit_request('event','create',$1,null,'QA')", [two.row?.v]);
  const twoRef = (await q1("select plan_ref from public.custom_plans where id = $1", [two.row?.v])).plan_ref;
  const P1 = await mkUser("p1"), P2 = await mkUser("p2"), P3 = await mkUser("p3");
  const reqAs = async (who) => (await as(who.auth, "insert into public.plan_requests (plan_ref, status, party_size) values ($1, 'pending', 1) returning id", [twoRef])).row?.id;
  const R1 = await reqAs(P1), R2 = await reqAs(P2), R3 = await reqAs(P3);
  const st = async (id) => (await q1("select status from public.plan_requests where id = $1", [id]))?.status;
  ok("2 seats, 3 requests: the first two wait for the admin, the third goes to the waiting list", (await st(R1)) === "pending" && (await st(R2)) === "pending" && (await st(R3)) === "waitlisted", [await st(R1), await st(R2), await st(R3)].join(","));
  ok("…and the third is told they're on the waiting list", !!(await q1("select 1 x from public.admin_notifications where user_id = $1 and kind = 'seat_waitlisted'", [P3.uid])));
  r = await as(A.auth, "update public.plan_requests set status = 'approved' where id = any($1::bigint[])", [[R1, R2]]); ok("admin approves the first two", r.ok, r.err);
  r = await as(P1.auth, "update public.plan_requests set status = 'cancelled' where id = $1", [R1]); ok("one of them cancels", r.ok, r.err);
  ok("…the first in line moves up automatically and is told", (await st(R3)) === "pending" && !!(await q1("select 1 x from public.admin_notifications where user_id = $1 and kind = 'seat_next'", [P3.uid])), await st(R3));
  await c.query("set local session_replication_role = replica");
  await c.query("update public.plan_requests set status = 'declined', auto_closed_at = now() where id = $1", [R3]);
  await c.query("set local session_replication_role = origin");
  r = await as(A.auth, "update public.plan_requests set status = 'approved' where id = $1", [R3]); ok("an expired request can't be changed by the admin", !r.ok && /expired/.test(r.err), r.err);
  const P4 = await mkUser("p4"); const R4 = await reqAs(P4);
  await c.query("update public.plan_requests set status = 'declined', auto_closed_at = now() where id = $1", [R4]);
  ok("…and the member gets 'Sorry, better luck next time'", !!(await q1("select 1 x from public.admin_notifications where user_id = $1 and kind = 'seat_expired'", [P4.uid])));
  r = await as(A.auth, "select count(*)::int n from public.admin_all_requests(null, null) where request_id = $1 and expired", [R4]); ok("…and the admin list marks it expired", r.ok && r.row.n === 1, r.err);

  console.log("\nHost application · one main admin approves, host is active at once (no second approval)");
  await c.query("delete from public.host_applications where user_id = $1", [M.uid]);   // rolled back: the member may have a real open application on live
  r = await as(M.auth, "insert into public.host_applications (city_slug, plan_title, category, pitch, new_event) select 'ahmedabad', 'QA_host_app', 'games', 'QA pitch', $1::jsonb returning id", [JSON.stringify({ title: "QA_host_event", starts_at: iso(120), ends_at: iso(122), area: "QA" })]);
  ok("member applies to host", r.ok, r.err);
  const APP = r.row?.id;
  r = await as(H.auth, "select public.admin_approve_host_application($1, null, null, null, true)", [APP]); ok("a host can't approve applications", !r.ok, r.err);
  r = await as(A.auth, "select public.admin_approve_host_application($1, null, null, null, true) v", [APP]); ok("main admin approves the application", r.ok, r.err);
  const hp = await q1("select status, deleted_at, application_id from public.host_profiles where user_id = $1", [M.uid]);
  ok("…the member is an active host right away", hp?.status === "active" && !hp?.deleted_at && String(hp?.application_id) === String(APP), JSON.stringify(hp));
  ok("…the application is marked approved", (await q1("select status from public.host_applications where id = $1", [APP]))?.status === "approved");
  ok("…no request waits for the other admin", +(await q1("select count(*) n from public.admin_requests where entity = 'host' and status = 'pending' and (new_value ->> 'application_id')::bigint = $1", [APP])).n === 0);
  r = await as(B.auth, "select public.admin_approve_host_application($1, null, null, null, true)", [APP]); ok("approving again is refused (already a host)", !r.ok && /already a host/.test(r.err), r.err);

  console.log("\nBUG-5 · withdrawing a new-event request hides its draft");
  const wd = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_withdraw", city_slug: "ahmedabad", category: "games", starts_at: iso(96), ends_at: iso(98), area: "QA", price: 0, price_type: "free", seats: 6 })]);
  // an old request still pending from the maker-checker days (new ones are approved at once)
  const legacy = async (planId) => { await c.query("update public.custom_plans set status = 'pending' where id = $1", [planId]);
    return (await q1("insert into public.admin_requests (entity, action, target_id, target_label, new_value, maker_id) select 'event', 'create', $1, 'QA legacy', '{}'::jsonb, $2 returning id", [planId, A.uid])).id; };
  const wrid = await legacy(wd.row?.v);
  r = await as(A.auth, "select public.admin_withdraw_request($1)", [wrid]); ok("maker withdraws the request", r.ok, r.err);
  const after = await q1("select status, deleted_at from public.custom_plans where id = $1", [wd.row?.v]);
  ok("…and the draft is hidden (deleted_at set), not left in the list", !!after?.deleted_at, JSON.stringify(after));
  r = await as(A.auth, "select public.admin_withdraw_request($1)", [wrid]); ok("withdrawing twice is refused", !r.ok && /already withdrawn/.test(r.err), r.err);
  const wd2 = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_legacy2", city_slug: "ahmedabad", category: "games", starts_at: iso(100), ends_at: iso(102), area: "QA", price: 0, price_type: "free", seats: 6 })]);
  const lrid = await legacy(wd2.row?.v);
  r = await as(A.auth, "select public.admin_decide_request($1, true, 'ok')", [lrid]); ok("an old pending request can be approved by the same admin now", r.ok, r.err);
  const wd3 = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_legacy3", city_slug: "ahmedabad", category: "games", starts_at: iso(104), ends_at: iso(106), area: "QA", price: 0, price_type: "free", seats: 6 })]);
  const rrid = await legacy(wd3.row?.v);
  await c.query("update public.admin_requests set status = 'rejected', checker_id = $2, checker_remark = 'QA', decided_at = now() where id = $1", [rrid, B.uid]);
  await c.query("update public.custom_plans set status = 'draft' where id = $1", [wd3.row?.v]);
  r = await as(A.auth, "select public.admin_resubmit_request($1, null, 'QA again') v", [rrid]);
  ok("an old rejected request, edited and resubmitted, goes live at once", r.ok && (await q1("select status from public.admin_requests where id = $1", [rrid]))?.status === "approved" && (await q1("select status from public.custom_plans where id = $1", [wd3.row?.v]))?.status === "approved", r.err);

  console.log("\nEvents · Active / Inactive switch (no delete)");
  const LIVE = draft.row?.v; const liveRef = (await q1("select plan_ref from public.custom_plans where id = $1", [LIVE])).plan_ref;
  r = await as(H.auth, "select public.admin_set_event_active($1, false, 'QA')", [LIVE]); ok("host can't switch an event off", !r.ok && /Main admins only/.test(r.err), r.err);
  r = await as(SUB.auth, "select public.admin_set_event_active($1, false, 'QA')", [LIVE]); ok("sub-admin can't switch an event off", !r.ok, r.err);
  r = await as(M.auth, "select public.admin_set_event_active($1, false, 'QA')", [LIVE]); ok("member can't switch an event off", !r.ok, r.err);
  r = await as(M.auth, "update public.custom_plans set is_active = false where id = $1 returning id", [LIVE]); ok("member can't flip the column directly", !r.ok || !r.rows.length);
  r = await as(A.auth, "select public.admin_set_event_active($1, false, 'QA_reason')", [LIVE]); ok("main admin sets it inactive", r.ok, r.err);
  ok("…the row stays (nothing deleted) and is inactive", (await q1("select is_active, deleted_at from public.custom_plans where id = $1", [LIVE]))?.is_active === false);
  ok("…and it's in the activity log with the reason", (await q1("select details->>'reason' r from public.audit_log where entity = 'event' and entity_id = $1 and action = 'deactivated' order by id desc limit 1", [String(LIVE)]))?.r === "QA_reason");
  r = await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null", [liveRef, M.uid]);
  ok("member can't request an inactive event", !r.ok && /isn't open/.test(r.err), r.err);
  r = await as(A.auth, "select public.admin_set_event_active($1, true, null)", [LIVE]); ok("main admin sets it active again", r.ok, r.err);
  r = await as(M.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null", [liveRef, M.uid]);
  ok("…and members can request it again", r.ok, r.err);
  await c.query("update public.plan_requests set status = 'approved' where plan_ref = $1 and user_id = $2", [liveRef, M.uid]);
  r = await as(A.auth, "select public.admin_set_event_active($1, false, 'QA')", [LIVE]);
  ok("can't switch off an event with confirmed guests (cancel it instead)", !r.ok && /confirmed seat/.test(r.err), r.err);
  r = await as(A.auth, "select public.admin_set_event_active($1, false, 'QA')", [-1]); ok("unknown event is refused", !r.ok);

  console.log("\nEvents · girls only / boys only");
  await c.query("update public.custom_plans set audience = 'women' where id = $1", [LIVE]);
  const askSeat = (who) => as(who.auth, "insert into public.plan_requests (plan_ref, status, party_size) select $1, 'pending', 1 where $2::uuid is not null", [liveRef, who.uid]);
  await c.query("update public.user_private set gender = null where user_id = $1", [H.uid]);
  r = await askSeat(H); ok("girls-only plan asks members without a gender to add it", !r.ok && /Add your gender/.test(r.err), r.err);
  await c.query("update public.user_private set gender = 'man' where user_id = $1", [H.uid]);
  r = await askSeat(H); ok("girls-only plan refuses a man", !r.ok && /for girls only/.test(r.err), r.err);
  await c.query("update public.user_private set gender = 'woman' where user_id = $1", [H.uid]);
  r = await askSeat(H); ok("girls-only plan accepts a woman", r.ok, r.err);
  r = await as(A.auth, "select public.admin_save_event_draft($1, $2::jsonb) v", [LIVE, JSON.stringify({ audience: "everyone" })]);
  ok("an unknown audience value is refused", !r.ok, r.err);
  r = await as(A.auth, "update public.custom_plans set category = 'bhakti' where id = $1 returning id", [LIVE]);
  ok("new types (bhajan & bhakti) are allowed", r.ok || /permission|policy/.test(r.err ?? ""), r.err);

  console.log("\nEvents · day / night and new types");
  r = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_bhajan", city_slug: "jaipur", category: "bhakti", starts_at: iso(90), ends_at: iso(92), area: "QA", price: 0, price_type: "free", seats: 10, audience: "mixed", day_part: "night" })]);
  ok("admin creates a Bhajan & Bhakti event marked as a night event", r.ok && (await q1("select category, day_part from public.custom_plans where id = $1", [r.row?.v]))?.day_part === "night", r.err);
  r = await as(A.auth, "select public.admin_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_bad", city_slug: "jaipur", category: "games", starts_at: iso(90), ends_at: iso(92), area: "QA", price: 0, price_type: "free", seats: 10, day_part: "evening" })]);
  ok("an unknown day/night value is refused", !r.ok, r.err);

  console.log("\nMerch · join the drop");
  r = await as(M.auth, "select public.join_merch_drop('board-games-tote', 'Bone', 'One size')"); ok("member joins a drop", r.ok, r.err);
  r = await as(M.auth, "select public.join_merch_drop('board-games-tote', 'Ink', 'One size')"); ok("…joining again just updates the colour (no duplicate)", r.ok && (await q1("select count(*)::int n, max(colour) c from public.merch_interest where item = 'board-games-tote' and user_id = $1", [M.uid]))?.c === "Ink", r.err);
  r = await as(M.auth, "select count(*)::int n from public.merch_interest"); ok("member sees only their own drops", r.ok && r.row.n === 1, r.err);
  r = await as(H.auth, "select count(*)::int n from public.merch_interest where user_id = $1", [M.uid]); ok("another member can't see them", r.ok && r.row.n === 0, r.err);
  r = await as(M.auth, "insert into public.merch_interest (user_id, item, colour, size) values ($1, 'x-item', 'Bone', 'M')", [M.uid]); ok("nobody writes the table directly", !r.ok);
  r = await as(M.auth, "select public.join_merch_drop('board-games-tote', 'Bone', 'XXXL')"); ok("an unknown size is refused", !r.ok);
  r = await as("anon", "select public.join_merch_drop('board-games-tote', 'Bone', 'M')"); ok("visitors must log in to join", !r.ok);
  r = await as(M.auth, "select * from public.admin_merch_interest()"); ok("members can't read the demand report", !r.ok);
  r = await as(A.auth, "select count(*)::int n from public.admin_merch_interest()"); ok("the team sees demand per piece, colour and size", r.ok, r.err);
  r = await as(M.auth, "select public.leave_merch_drop('board-games-tote')"); ok("member leaves the drop", r.ok && (await q1("select count(*)::int n from public.merch_interest where user_id = $1", [M.uid])).n === 0, r.err);

  console.log("\nEvent library · who can hide example plans");
  r = await as(A.auth, "select public.admin_hide_template('quiz-night', true)"); ok("main admin sets an example plan inactive", r.ok, r.err);
  ok("…and it's in the hidden list everyone reads", (await as("anon", "select count(*)::int n from public.hidden_templates where key = 'quiz-night'")).row?.n === 1);
  r = await as(A.auth, "select public.admin_hide_template('quiz-night', false)");
  ok("main admin sets it active again", r.ok && (await q1("select count(*)::int n from public.hidden_templates where key = 'quiz-night'")).n === 0, r.err);
  r = await as(H.auth, "select public.admin_hide_template('quiz-night', true)"); ok("host can't switch example plans off", !r.ok && /Main admins only/.test(r.err), r.err);
  r = await as(SUB.auth, "select public.admin_hide_template('quiz-night', true)"); ok("sub-admin can't switch example plans off", !r.ok, r.err);
  r = await as(M.auth, "insert into public.hidden_templates (key) values ('x')"); ok("member can't write the hidden list directly", !r.ok);
  r = await as(H.auth, "select public.host_save_event_draft(null, $1::jsonb) v", [JSON.stringify({ title: "QA_lib", category: "games", starts_at: iso(80), ends_at: iso(82), area: "QA", price: 99, price_type: "reservation", seats: 8, event_type: "Boards & Chai" })]);
  ok("host adds an event from a card (draft, their own event)", r.ok && (await q1("select host_id from public.custom_plans where id = $1", [r.row?.v]))?.host_id === H_ID, r.err);

  console.log("\nPoint 9 · brand & venue enquiries are trackable");
  r = await as("anon", "select public.submit_partner_enquiry('QA_name','QA_company','venue','ahmedabad','9876543210',null,null,'QA') v");
  ok("visitor sends an enquiry and gets a tracking code", r.ok && !!r.row.v.code, r.err);
  const code = r.row?.v.code;
  r = await as("anon", "select * from public.my_partner_enquiries($1::uuid[])", [[code]]);
  ok("…and can see its status with the code", r.ok && r.rows.length === 1 && r.rows[0].status === "new" && !("phone" in r.rows[0]));
  r = await as("anon", "select * from public.my_partner_enquiries($1::uuid[])", [["00000000-0000-0000-0000-000000000000"]]);
  ok("a wrong code shows nothing", r.ok && r.rows.length === 0);
  r = await as("anon", "select public.submit_partner_enquiry('Q','QA_company','venue','ahmedabad','9876543210',null,null,'')");
  ok("validation: too-short name refused", !r.ok, r.err);
  r = await as("anon", "select public.submit_partner_enquiry('QA_name','QA_company','venue','ahmedabad',null,null,null,'')");
  ok("validation: no phone and no email refused", !r.ok, r.err);
  r = await as("anon", "select public.submit_partner_enquiry($1,'QA_company','venue','ahmedabad','9876543210',null,null,$2) v", ["QA_<script>alert(1)</script>", "'; drop table users; --"]);
  ok("script/SQL text stored as plain text, not executed", r.ok && !!(await q1("select 1 x from public.users limit 1")));
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nDB suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
