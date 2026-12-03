// Secret Santa online: permission and reveal-timing tests against the real database,
// inside ONE transaction that is always ROLLED BACK (nothing is left on live).
// If migration 20261203000000 is not applied yet, it is applied inside the same transaction
// first, so this file is also the dry run of that migration.
// Run: npm run test:santa   (needs ../.secrets/supabase.env and ../supabase/.temp/pooler-url, both git-ignored)
import fs from "node:fs"; import path from "node:path"; import pg from "pg";

const root = path.resolve(import.meta.dirname, "../../..");
const pw = fs.readFileSync(`${root}/.secrets/supabase.env`, "utf8").trim().replace(/^SUPABASE_DB_PASSWORD=/, "");
const u = new URL(fs.readFileSync(`${root}/supabase/.temp/pooler-url`, "utf8").trim());
const c = new pg.Client({ host: u.hostname, port: +u.port, user: decodeURIComponent(u.username), password: pw, database: "postgres", ssl: { rejectUnauthorized: false } });

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  ✓", name); } else { fail++; fails.push(name); console.log("  ✗", name, extra); } };
const q1 = async (sql, p) => (await c.query(sql, p)).rows[0];
async function as(who, sql, p = []) {
  await c.query("savepoint s");
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who === "anon" ? { role: "anon" } : { sub: who, role: "authenticated" })]);
    await c.query(`set local role ${who === "anon" ? "anon" : "authenticated"}`);
    const r = await c.query(sql, p);
    await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); await c.query("release savepoint s");
    return { ok: true, rows: r.rows, row: r.rows[0] };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message, rows: [] }; }
}
const inDays = (d) => new Date(Date.now() + d * 864e5).toISOString();

await c.connect();
await c.query("begin");
try {
  for (const v of ["20261203000000_secret_santa_online", "20261203010000_santa_fixes"]) {
    const done = (await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [v.slice(0, 14)])).rows.length;
    if (!done) { await c.query(fs.readFileSync(`${root}/supabase/migrations/${v}.sql`, "utf8")); console.log(`  (migration ${v} applied inside this rolled-back transaction: dry run)`); }
  }
  const tag = Date.now().toString(36);
  const mkUser = async (name) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-santa-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let row = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!row) row = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    return { auth: a.id, uid: row.id };
  };
  const H = await mkUser("host"), P1 = await mkUser("p1"), P2 = await mkUser("p2"), P3 = await mkUser("p3"), X = await mkUser("outsider");

  // ---- create ----
  let r = await as("anon", "select public.santa_create('x', null, null, $1, true, 'Anon') v", [inDays(2)]);
  ok("logged-out visitor cannot create a game", !r.ok);
  r = await as(H.auth, "select public.santa_create('Office', '500', 'Funny', now() + interval '5 minutes', true, 'Host') v");
  ok("reveal time less than 10 minutes away is refused", !r.ok && /10 minutes/.test(r.err), r.err);
  r = await as(H.auth, "select public.santa_create('Office Santa', '₹500', 'Funny', $1, true, 'Host') v", [inDays(2)]);
  ok("host creates a game and gets a 6-letter code", r.ok && /^[A-HJ-NP-Z2-9]{6}$/.test(r.row.v), r.err);
  const code = r.row?.v;
  const G = (await q1("select id from public.santa_games where code = $1", [code])).id;

  // ---- join ----
  r = await as(P1.auth, "select public.santa_join($1, 'Pia') v", [code.toLowerCase()]);
  ok("player joins with the code (lower case works too)", r.ok && r.row.v === G, r.err);
  r = await as(P1.auth, "select public.santa_draw($1)", [G]);
  ok("a player cannot draw", !r.ok);
  r = await as(H.auth, "select public.santa_draw($1)", [G]);
  ok("draw with only 2 players is refused", !r.ok && /at least 3/.test(r.err), r.err);
  r = await as(X.auth, "select public.santa_join('ZZZZZZ', 'X') v");
  ok("a wrong code is refused", !r.ok && /No game/.test(r.err), r.err);
  await as(P2.auth, "select public.santa_join($1, 'Ravi')", [code]);
  await as(P3.auth, "select public.santa_join($1, 'Meera')", [code]);
  r = await as(X.auth, "select count(*)::int n from public.santa_players where game_id = $1", [G]);
  ok("an outsider cannot see the players", r.ok && r.row.n === 0);
  r = await as(P2.auth, "select count(*)::int n from public.santa_players where game_id = $1", [G]);
  ok("a player sees everyone who joined (4)", r.ok && r.row.n === 4, JSON.stringify(r.row));

  // ---- draw ----
  await c.query("update public.santa_games set reveal_at = now() + interval '5 minutes' where id = $1", [G]);
  r = await as(H.auth, "select public.santa_draw($1)", [G]);
  ok("draw is refused when the reveal time is less than 10 minutes away", !r.ok && /too close/.test(r.err), r.err);
  await c.query("update public.santa_games set reveal_at = now() + interval '2 days' where id = $1", [G]);
  r = await as(P1.auth, "select revealed from public.santa_status($1)", [G]);
  ok("santa_status: a player is told NOT revealed before the draw", r.ok && r.rows.length === 1 && r.row.revealed === false, JSON.stringify(r.rows));
  r = await as(X.auth, "select revealed from public.santa_status($1)", [G]);
  ok("santa_status: an outsider gets nothing", r.ok && r.rows.length === 0);
  r = await as(H.auth, "select public.santa_draw($1)", [G]);
  ok("host draws with 4 players", r.ok, r.err);
  const pairs = (await c.query("select giver_id, receiver_id from public.santa_pairs where game_id = $1", [G])).rows;
  const ids = [H, P1, P2, P3].map((x) => x.uid);
  ok("draw: 4 pairs, nobody gets themselves, everyone gives and gets once",
    pairs.length === 4 && pairs.every((p) => p.giver_id !== p.receiver_id)
    && new Set(pairs.map((p) => p.giver_id)).size === 4 && new Set(pairs.map((p) => p.receiver_id)).size === 4
    && pairs.every((p) => ids.includes(p.giver_id) && ids.includes(p.receiver_id)));
  r = await as(H.auth, "select public.santa_draw($1)", [G]);
  ok("drawing twice is refused", !r.ok && /already drawn/.test(r.err), r.err);
  r = await as(X.auth, "select public.santa_join($1, 'Late')", [code]);
  ok("nobody can join after the draw", !r.ok && /already drawn/.test(r.err), r.err);
  r = await as(P1.auth, "select public.santa_leave($1)", [G]);
  ok("nobody can leave after the draw", !r.ok);

  // ---- before the reveal ----
  r = await as(P1.auth, "select giver_id, receiver_id from public.santa_pairs where game_id = $1", [G]);
  ok("BEFORE reveal: a player sees only their own pair (who they give to)", r.ok && r.rows.length === 1 && r.rows[0].giver_id === P1.uid, JSON.stringify(r.rows));
  r = await as(P1.auth, "select 1 from public.santa_pairs where game_id = $1 and receiver_id = $2", [G, P1.uid]);
  ok("BEFORE reveal: a player cannot see who their own Santa is", r.ok && r.rows.length === 0);
  r = await as(H.auth, "select count(*)::int n from public.santa_pairs where game_id = $1", [G]);
  ok("host sees every pair, including who the host's own Santa is", r.ok && r.row.n === 4);
  r = await as(X.auth, "select count(*)::int n from public.santa_pairs where game_id = $1", [G]);
  ok("an outsider sees no pairs", r.ok && r.row.n === 0);
  r = await as(P1.auth, "insert into public.santa_media (game_id, path, kind) values ($1, $2, 'photo')", [G, `${G}/${P1.auth}/a.jpg`]);
  ok("BEFORE reveal: posting a gift photo is refused", !r.ok);
  r = await as(P1.auth, "select public.santa_set_reveal($1, now() + interval '1 day')", [G]);
  ok("a player cannot change the reveal time", !r.ok);
  r = await as(H.auth, "select public.santa_set_reveal($1, now() + interval '3 days')", [G]);
  ok("host can move the reveal time before the reveal", r.ok, r.err);

  // ---- the reveal moment (simulated: reveal time set into the past) ----
  await c.query("update public.santa_games set reveal_at = now() - interval '1 minute' where id = $1", [G]);
  r = await as(P1.auth, "select count(*)::int n from public.santa_pairs where game_id = $1", [G]);
  ok("AFTER reveal: every player sees every pair", r.ok && r.row.n === 4);
  r = await as(P1.auth, "select revealed from public.santa_status($1)", [G]);
  ok("santa_status: a player is told revealed after the reveal time", r.ok && r.row?.revealed === true);
  r = await as(P1.auth, "insert into public.santa_media (game_id, user_id, path, kind) values ($1, $2, 'anything/at/all.exe', 'photo')", [G, P1.uid]);
  ok("a post pointing outside the poster's own folder is refused", !r.ok);
  r = await as(P1.auth, "select count(*)::int n from storage.objects where bucket_id = 'santa-media' and name like '------------------------------------/%'");
  ok("a 36-dash folder name is just denied, not an error", r.ok, r.err);
  r = await as(X.auth, "select count(*)::int n from public.santa_pairs where game_id = $1", [G]);
  ok("AFTER reveal: an outsider still sees nothing", r.ok && r.row.n === 0);
  r = await as(H.auth, "select public.santa_set_reveal($1, now() + interval '1 day')", [G]);
  ok("AFTER reveal: the reveal time cannot be changed", !r.ok);

  // ---- posts and votes ----
  r = await as(P1.auth, "insert into public.santa_media (game_id, user_id, path, kind, caption) values ($1, $2, $3, 'photo', 'Socks!') returning id", [G, P1.uid, `${G}/${P1.auth}/a.jpg`]);
  ok("AFTER reveal: a player posts a gift photo", r.ok, r.err);
  const m1 = r.row?.id;
  r = await as(P1.auth, "insert into public.santa_media (game_id, user_id, path, kind) values ($1, $2, $3, 'video')", [G, P2.uid, `${G}/${P2.auth}/b.mp4`]);
  ok("a player cannot post in someone else's name", !r.ok);
  r = await as(X.auth, "insert into public.santa_media (game_id, path, kind) values ($1, $2, 'photo')", [G, `${G}/${X.auth}/c.jpg`]);
  ok("an outsider cannot post", !r.ok);
  r = await as(P1.auth, "select public.santa_vote($1, 'funniest', $2)", [G, m1]);
  ok("you cannot vote for your own post", !r.ok && /own post/.test(r.err), r.err);
  r = await as(P2.auth, "select public.santa_vote($1, 'funniest', $2)", [G, m1]);
  ok("another player votes Funniest Gift", r.ok, r.err);
  r = await as(P2.auth, "select public.santa_vote($1, 'funniest', $2)", [G, m1]);
  const nv = (await q1("select count(*)::int n from public.santa_votes where game_id = $1 and voter_id = $2 and category = 'funniest'", [G, P2.uid])).n;
  ok("voting again in the same category keeps one vote", r.ok && nv === 1);
  r = await as(P2.auth, "select public.santa_vote($1, 'bestest', $2)", [G, m1]);
  ok("an unknown category is refused", !r.ok);
  r = await as(X.auth, "select public.santa_vote($1, 'surprise', $2)", [G, m1]);
  ok("an outsider cannot vote", !r.ok);
  r = await as(H.auth, "select count(*)::int n from public.santa_votes where game_id = $1", [G]);
  ok("host sees the votes (leaderboard)", r.ok && r.row.n === 1);
  r = await as(X.auth, "select count(*)::int n from public.santa_media where game_id = $1", [G]);
  ok("an outsider sees no posts", r.ok && r.row.n === 0);

  // ---- files in the private bucket ----
  const bucket = await q1("select public, file_size_limit from storage.buckets where id = 'santa-media'");
  ok("bucket santa-media is private with a 25 MB limit", bucket && bucket.public === false && +bucket.file_size_limit === 26214400, JSON.stringify(bucket));
  r = await as(P1.auth, "insert into storage.objects (bucket_id, name) values ('santa-media', $1)", [`${G}/${P1.auth}/gift.jpg`]);
  ok("a player can upload into their own folder of the game", r.ok, r.err);
  r = await as(P1.auth, "insert into storage.objects (bucket_id, name) values ('santa-media', $1)", [`${G}/${P2.auth}/gift.jpg`]);
  ok("a player cannot upload into someone else's folder", !r.ok);
  r = await as(X.auth, "insert into storage.objects (bucket_id, name) values ('santa-media', $1)", [`${G}/${X.auth}/gift.jpg`]);
  ok("an outsider cannot upload", !r.ok);
  r = await as(X.auth, "select count(*)::int n from storage.objects where bucket_id = 'santa-media' and name like $1", [`${G}/%`]);
  ok("an outsider cannot see the files", r.ok && r.row.n === 0);
  r = await as(P3.auth, "select count(*)::int n from storage.objects where bucket_id = 'santa-media' and name like $1", [`${G}/%`]);
  ok("another player can see the files", r.ok && r.row.n === 1, JSON.stringify(r.row));

  // ---- delete ----
  r = await as(P1.auth, "select public.santa_delete($1)", [G]);
  ok("a player cannot delete the game", !r.ok);
  r = await as(H.auth, "select public.santa_delete($1)", [G]);
  const left = await q1("select (select count(*) from public.santa_players where game_id = $1)::int p, (select count(*) from public.santa_pairs where game_id = $1)::int q, (select count(*) from public.santa_media where game_id = $1)::int m", [G]);
  ok("host deletes the game; players, pairs and posts go with it", r.ok && left.p === 0 && left.q === 0 && left.m === 0, JSON.stringify(left));
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nSanta DB suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
