// Admin "Payments" tab + refund approval card, on iPhone WebKit, Pixel Chromium and desktop.
// Screen test only: every Supabase call is answered inside the browser by this file (page.route), so nothing on live
// is read or written and no real person is notified. The real refund chain (Razorpay Test Mode) is checked by hand
// in the browser pane and listed in TESTING.md.
// Run: npx playwright test -c playwright.qa.config.ts tests/qa/15-payments-refunds.spec.ts --no-deps
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const REF = "eqzwolwhecotwiphmjrd";
const SHOTS = path.resolve(__dirname, "../../test-results/payments");
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const uid = "00000000-0000-4000-8000-000000000001";
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: uid, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.sig`;
const user = { id: uid, aud: "authenticated", role: "authenticated", email: "admin@example.com", app_metadata: { provider: "google" }, user_metadata: {}, created_at: "2026-11-01T00:00:00Z" };

const PAYMENTS = [
  { id: 11, created_at: "2026-11-28T10:00:00Z", paid_at: "2026-11-28T10:01:00Z", amount: 29900, refunded_amount: 0, refundable: 29900, status: "paid", method: "upi",
    rzp_order_id: "order_TEST111", rzp_payment_id: "pay_TEST111", request_id: 501, plan_ref: "chai-walk-jaipur-20261205", plan_title: "Chai walk",
    user_id: uid, customer_name: "Riya Sharma", customer_email: "riya@example.com", customer_phone: "+919800000000", error_reason: null, open_refund: null },
  { id: 12, created_at: "2026-11-27T09:00:00Z", paid_at: "2026-11-27T09:02:00Z", amount: 9900, refunded_amount: 4000, refundable: 5900, status: "partially_refunded", method: "card",
    rzp_order_id: "order_TEST112", rzp_payment_id: "pay_TEST112", request_id: 502, plan_ref: "board-games-jaipur-20261206", plan_title: "Board games night",
    user_id: uid, customer_name: "Aman Gupta", customer_email: "aman@example.com", customer_phone: null, error_reason: null, open_refund: null },
  { id: 13, created_at: "2026-11-26T08:00:00Z", paid_at: null, amount: 9900, refunded_amount: 0, refundable: 9900, status: "failed", method: "card",
    rzp_order_id: "order_TEST113", rzp_payment_id: null, request_id: null, plan_ref: "board-games-jaipur-20261206", plan_title: "Board games night",
    user_id: uid, customer_name: "Neha Jain", customer_email: "neha@example.com", customer_phone: null, error_reason: "Card declined by bank", open_refund: null },
];
const REFUNDS = [
  { id: 7, payment_id: 12, rzp_payment_id: "pay_TEST112", amount: 4000, reason: "Venue changed, partial money back", source: "dashboard", status: "processed",
    rzp_refund_id: "rfnd_TEST7", rzp_status: "processed", error: null, req_no: "REQ-2000", requested_by: "Admin One", decided_by: "Admin Two", decided_note: null,
    customer_name: "Aman Gupta", plan_title: "Board games night", created_at: "2026-11-27T12:00:00Z", decided_at: "2026-11-27T13:00:00Z", processed_at: "2026-11-27T13:01:00Z", mine: true },
  { id: 8, payment_id: 11, rzp_payment_id: "pay_TEST111", amount: 29900, reason: "Seat declined", source: "auto", status: "failed",
    rzp_refund_id: null, rzp_status: null, error: "The amount must be atleast INR 1.00 · http 400", req_no: null, requested_by: null, decided_by: null, decided_note: null,
    customer_name: "Riya Sharma", plan_title: "Chai walk", created_at: "2026-11-28T12:00:00Z", decided_at: "2026-11-28T12:00:00Z", processed_at: null, mine: false },
  { id: 10, payment_id: 13, rzp_payment_id: "pay_TEST114", amount: 5000, reason: "Host was late", source: "dashboard", status: "processing",
    rzp_refund_id: null, rzp_status: null, error: "Not confirmed yet: http 502", req_no: "REQ-2003", requested_by: "Admin Two", decided_by: "Admin One", decided_note: null,
    customer_name: "Kabir Rao", plan_title: "Chai walk", created_at: "2026-11-28T14:00:00Z", decided_at: "2026-11-28T14:05:00Z", processed_at: null, mine: false },
];
const SUMMARY = { collected: 39800, successful: 2, failed: 1, refunded: 4000, refunds_done: 1, pending_refunds: 0, pending_amount: 0, net: 35800 };
const REQUESTS = [{
  id: 90, req_no: "REQ-2001", entity: "refund", action: "refund", target_id: 11, target_label: "Rs 100.00 to Riya Sharma · Chai walk",
  old_value: { paid: 29900, refunded: 0 }, new_value: { refund_id: 9, amount: 10000, balance_after: 19900, payment: "pay_TEST111", reason: "Arrived late, part refund" },
  status: "pending", maker_id: "00000000-0000-4000-8000-000000000002", maker_name: "Admin Two", maker_note: "Arrived late, part refund", checker_name: null, checker_remark: null,
  resubmits: 0, created_at: "2026-11-29T08:00:00Z", decided_at: null, mine: false,
}];

async function fakeSupabase(page: Page) {
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  await page.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch {} }, [`sb-${REF}-auth-token`,
    JSON.stringify({ access_token: jwt, token_type: "bearer", expires_in: 3600, expires_at: 4102444800, refresh_token: "r", user })]);
  await page.route(`https://${REF}.supabase.co/**`, async (route) => {
    const u = new URL(route.request().url());
    const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname.startsWith("/auth/v1/user")) return json(user);
    const m = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)/);
    if (m) {
      const fn = m[1]; let body: Record<string, unknown> = {}; try { body = route.request().postDataJSON() ?? {}; } catch {}
      calls.push({ fn, body });
      switch (fn) {
        case "me": return json({ id: uid, display_name: "Admin One", avatar_url: null, city_slug: "jaipur", role: "admin", is_host: false, profile_score: 80, profile_complete: true, phone_verified: false, email_verified: true });
        case "my_team_access": return json({ is_super: true, cities: ["jaipur", "ahmedabad"] });
        case "admin_dashboard": return json({ approvals: { waiting_for_me: 1, pending: 1, approved: 0, rejected: 0 } });
        case "admin_payments_summary": return json(SUMMARY);
        case "admin_payments": return json(PAYMENTS);
        case "admin_refunds": return json(REFUNDS);
        case "admin_approvals_page": {
          const filtered = REQUESTS.filter(x => (!body.p_kind || x.entity === body.p_kind) && (body.p_status === "all" || x.status === body.p_status) && (!body.p_query || x.req_no.toLowerCase().includes(String(body.p_query).toLowerCase())));
          return json({ items: filtered, total: filtered.length, counts: { pending: REQUESTS.length }, kinds: { refund: REQUESTS.length }, all_count: REQUESTS.length, focus: REQUESTS.find(x => x.req_no === body.p_focus) ?? null });
        }
        case "admin_requests_list": return json(REQUESTS);
        case "admin_hosts": return json([]);
        case "admin_recheck_refund": await new Promise((r) => setTimeout(r, 400)); return json(null);
        case "admin_start_refund": await new Promise((r) => setTimeout(r, 600)); return json("REQ-2002");
        default: return json([]);
      }
    }
    if (u.pathname.startsWith("/rest/v1/")) return json([]);
    if (u.pathname.startsWith("/storage/")) return route.fulfill({ status: 404, body: "" });
    return json({});
  });
  return calls;
}
const consoleErrors = (page: Page) => {
  const errs: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  page.on("pageerror", (e) => errs.push(String(e)));
  return errs;
};
// the site's service worker would send calls past page.route (WebKit), so it is switched off for this screen test
test.use({ serviceWorkers: "block" });

const shot = async (page: Page, name: string) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}-${test.info().project.name}.png`), fullPage: true });
};

test.describe("admin Payments tab", () => {
  test("shows totals and every transaction with ids, customer, amount, method, date and status", async ({ page }) => {
    const errs = consoleErrors(page); await fakeSupabase(page);
    await page.goto("admin/?tab=payments");
    await expect(page.getByRole("button", { name: /💳 Payments/ })).toBeVisible({ timeout: 20_000 });
    const main = page.locator(".adm-root");
    await expect(main.getByText("Total collections")).toBeVisible();
    await expect(main.locator(".dash-card").filter({ hasText: "Total collections" })).toContainText("₹398");
    await expect(main.locator(".dash-card").filter({ hasText: "Failed payments" })).toContainText("1");
    await expect(main.locator(".dash-card").filter({ hasText: "Total refunds" })).toContainText("₹40");
    await expect(main.locator(".dash-card").filter({ hasText: "Pending refunds" })).toBeVisible();
    for (const t of ["pay_TEST111", "order_TEST111", "#501", "Riya Sharma", "riya@example.com", "₹299", "UPI", "Card declined by bank"]) {
      await expect(main.getByText(t, { exact: false }).first()).toBeVisible();
    }
    await expect(main.locator(".adm-chip", { hasText: "Part refunded" })).toBeVisible();
    // failed payment and payments without a Razorpay id never get a Refund button
    await expect(main.getByRole("button", { name: "Refund →" })).toHaveCount(2);
    const txt = await main.innerText();
    expect(txt.includes("—"), "no long dash on the page").toBe(false);
    await shot(page, "01-transactions");
    expect(errs.filter((e) => !/Failed to load resource|favicon|manifest|service ?worker|interactive-widget/i.test(e))).toEqual([]);
  });

  test("refund sheet shows original, refunded and balance, blocks bad amounts and sends only once", async ({ page }) => {
    const errs = consoleErrors(page); const calls = await fakeSupabase(page);
    await page.goto("admin/?tab=payments");
    const row = page.locator("tr").filter({ hasText: "Aman Gupta" });
    await row.getByRole("button", { name: "Refund →" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toContainText("Original amount"); await expect(dlg).toContainText("₹99");
    await expect(dlg).toContainText("Already refunded"); await expect(dlg).toContainText("₹40");
    await expect(dlg).toContainText("Can still refund"); await expect(dlg).toContainText("₹59");
    await shot(page, "02-refund-sheet");
    // empty reason
    await dlg.getByRole("button", { name: "Send for approval" }).click();
    await expect(dlg.getByRole("alert")).toContainText("reason");
    // partial above the balance
    await dlg.getByRole("button", { name: "Partial refund" }).click();
    await dlg.getByLabel(/Amount in ₹/).fill("60");
    await dlg.getByLabel(/Reason/).fill("Arrived very late");
    await dlg.getByRole("button", { name: "Send for approval" }).click();
    await expect(dlg.getByRole("alert")).toContainText("Only ₹59 can still be refunded");
    // bad number
    await dlg.getByLabel(/Amount in ₹/).fill("12.345");
    await dlg.getByRole("button", { name: "Send for approval" }).click();
    await expect(dlg.getByRole("alert")).toContainText("Use a number like 50");
    expect(calls.filter((c) => c.fn === "admin_start_refund")).toHaveLength(0);
    // good partial, double click -> exactly one request, amount in paise
    await dlg.getByLabel(/Amount in ₹/).fill("25.50");
    await dlg.getByRole("button", { name: "Send for approval" }).dblclick();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    const sent = calls.filter((c) => c.fn === "admin_start_refund");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({ p_payment: 12, p_amount: 2550, p_reason: "Arrived very late" });
    // after sending, the Refund management list opens on Pending Approval
    await expect(page.getByRole("button", { name: /Pending Approval/ })).toHaveClass(/on/);
    expect(errs.filter((e) => !/Failed to load resource|favicon|manifest|service ?worker|interactive-widget/i.test(e))).toEqual([]);
  });

  test("full refund sends the whole balance", async ({ page }) => {
    const calls = await fakeSupabase(page);
    await page.goto("admin/?tab=payments");
    await page.locator("tr").filter({ hasText: "Riya Sharma" }).getByRole("button", { name: "Refund →" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg.getByRole("button", { name: /Full refund ₹299/ })).toHaveClass(/on/);
    await dlg.getByLabel(/Reason/).fill("Event cancelled by venue");
    await dlg.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    expect(calls.filter((c) => c.fn === "admin_start_refund")[0].body).toEqual({ p_payment: 11, p_amount: 29900, p_reason: "Event cancelled by venue" });
  });

  test("Refund management lists statuses, who started and approved, Razorpay ids and errors", async ({ page }) => {
    const errs = consoleErrors(page); const calls = await fakeSupabase(page);
    await page.goto("admin/?tab=payments");
    await page.getByRole("button", { name: /Refund management/ }).click();
    const main = page.locator(".adm-root");
    for (const t of ["Pending Approval", "Processing", "Processed", "Failed", "Rejected"]) await expect(main.getByRole("button", { name: new RegExp(t) })).toBeVisible();
    for (const t of ["rfnd_TEST7", "REQ-2000", "You", "Admin Two", "Automatic", "The amount must be atleast INR 1.00", "Venue changed, partial money back"]) {
      await expect(main.getByText(t, { exact: false }).first()).toBeVisible();
    }
    await main.getByRole("button", { name: /^Failed/ }).click();
    await expect(main.getByText("Riya Sharma")).toBeVisible(); await expect(main.getByText("Aman Gupta")).toHaveCount(0);
    await main.getByRole("button", { name: /^All/ }).click();
    await shot(page, "03-refunds");
    // a refund stuck in Processing can be checked again with Razorpay (once per click, double click sends one call)
    await main.getByRole("button", { name: "Check again ↻" }).dblclick();
    await expect.poll(() => calls.filter((c) => c.fn === "admin_recheck_refund").length).toBe(1);
    expect(calls.find((c) => c.fn === "admin_recheck_refund")?.body).toEqual({ p_refund: 10 });
    expect(errs.filter((e) => !/Failed to load resource|favicon|manifest|service ?worker|interactive-widget/i.test(e))).toEqual([]);
  });
});

test.describe("refund request in Approvals", () => {
  test("the checker sees paid, already refunded, refund now, left after and the reason", async ({ page }) => {
    const errs = consoleErrors(page); await fakeSupabase(page);
    await page.goto("admin/?tab=approvals&req=REQ-2001");
    const dlg = page.getByRole("dialog");
    await expect(dlg).toContainText("💳 Refund", { timeout: 20_000 });
    for (const t of ["Paid", "₹299", "Already refunded", "Refund now", "₹100", "Left after this", "₹199", "pay_TEST111", "Arrived late, part refund"]) await expect(dlg).toContainText(t);
    await expect(dlg.getByRole("button", { name: "✓ Approve" })).toBeVisible();
    await expect(dlg.getByRole("button", { name: "✕ Reject" })).toBeVisible();
    await shot(page, "04-approval-card");
    expect(errs.filter((e) => !/Failed to load resource|favicon|manifest|service ?worker|interactive-widget/i.test(e))).toEqual([]);
  });
});
