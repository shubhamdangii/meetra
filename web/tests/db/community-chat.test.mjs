// Static migration regression checks; these do not execute SQL or connect to any database.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import path from "node:path";
const sql = fs.readFileSync(path.resolve(import.meta.dirname, "../../../supabase/migrations/20261208090000_community_chat.sql"), "utf8");
test("migration gates approved/attended paid bookings and active hosts", () => {
  assert.match(sql, /private\.door_eligible\(r\) and r\.refund_status is null/);
  assert.match(sql, /h\.status='active' and h\.deleted_at is null/);
  assert.match(sql, /c\.status='approved' and c\.deleted_at is null/);
});
test("read-only cutoff enforced in send RPC, not just UI", () => {
  assert.match(sql, /c\.ends_at\+interval '7 days'>clock_timestamp\(\)/);
  assert.match(sql, /not private\.community_access\(p_ref\)/);
});
test("direct writes revoked, messages protected by RLS", () => {
  assert.match(sql, /community_messages enable row level security/);
  assert.match(sql, /grant select on public\.community_messages to authenticated/);
  assert.match(sql, /using \(hidden_at is null and private\.community_access\(plan_ref\)\)/);
  assert.doesNotMatch(sql, /grant (?:insert|update|delete|all) on public\.community_messages/i);
});
test("moderation RPC requires admin and reports require membership", () => {
  assert.equal((sql.match(/if not private\.is_admin\(\) then/g) ?? []).length, 2);
  assert.match(sql, /not private\.community_access\(m\.plan_ref\)/);
});
