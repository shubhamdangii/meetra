// Sends refunds to Razorpay. Called ONLY by the database with the shared X-Push-Secret header:
//   POST { refund_id }    a dashboard refund the OTHER main admin just approved (maker-checker)
//   POST { request_id }   automatic refunds: a paid seat request was declined, or cancelled before approval
// Every refund is a row in public.refunds with status "processing". Each row is claimed once (sent_at), so a
// repeated call never refunds twice. Razorpay's answer (refund id + status) or its error is stored on the row;
// the razorpay-webhook function later moves "processing" to "processed" / "failed".
import { admin, safeEqual, SUPABASE_URL } from "../_shared/common.ts";
import { canUsePaymentKey, canUsePaymentPlan } from "../_shared/payment-stage-scope.ts";

const KEY_ID = Deno.env.get("RAZORPAY_KEY_ID") ?? "";
const KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";
const HOOK = Deno.env.get("PUSH_HOOK_SECRET") ?? "";
const RZP = "https://api.razorpay.com/v1";
const AUTH = "Basic " + btoa(`${KEY_ID}:${KEY_SECRET}`);

type Refund = { id: number; payment_id: number; amount: number; reason: string; source: string };
type Payment = { id: number; amount: number; rzp_payment_id: string | null; request_id: number | null; plan_ref: string | null };

const errText = (j: Record<string, any>, status: number) =>
  [j?.error?.description, j?.error?.field && `field: ${j.error.field}`, j?.error?.reason && `reason: ${j.error.reason}`, `http ${status}`]
    .filter(Boolean).join(" · ").slice(0, 300);

async function log(action: string, refundId: number, summary: string, details: Record<string, unknown>) {
  await admin.from("audit_log").insert({ actor_name: "Razorpay", action, entity: "refund", entity_id: String(refundId), summary, details });
}

async function sendOne(r: Refund): Promise<"ok" | "failed" | "skipped"> {
  // Check scope before claiming the refund; no non-QA row is changed on staging.
  const { data: p, error: lookupError } = await admin.from("payments").select("id, amount, rzp_payment_id, request_id, plan_ref").eq("id", r.payment_id).single<Payment>();
  if (lookupError || !p || !canUsePaymentPlan(SUPABASE_URL, p.plan_ref)) return "failed";
  if (!Number.isSafeInteger(r.amount) || r.amount <= 0 || r.amount > p.amount) return "failed";
  // claim the row: only one call may ever send it
  const { data: claimed, error: claimError } = await admin.from("refunds").update({ sent_at: new Date().toISOString() })
    .eq("id", r.id).eq("status", "processing").is("sent_at", null).is("rzp_refund_id", null).select("id");
  if (claimError) return "failed";
  if (!claimed?.length) return "skipped";
  const fail = async (msg: string) => {
    await admin.from("refunds").update({ status: "failed", error: msg.slice(0, 300) }).eq("id", r.id).eq("status", "processing");
    await log("failed", r.id, `Refund #${r.id} failed: ${msg}`.slice(0, 300), { amount: r.amount, payment_id: r.payment_id });
    return "failed" as const;
  };
  if (!p?.rzp_payment_id) return fail("Payment has no Razorpay payment id");
  try {
    // already made at Razorpay (e.g. an earlier call timed out after Razorpay accepted it)? then reuse it
    const lr = await fetch(`${RZP}/payments/${p.rzp_payment_id}/refunds?count=100`, { headers: { Authorization: AUTH } });
    if (!lr.ok) throw new Error("Existing refund lookup unavailable; no refund submitted");
    const lj = await lr.json();
    if (!Array.isArray(lj?.items)) throw new Error("Invalid provider refund list; no refund submitted");
    let made = lj.items.find((x: Record<string, any>) => String(x?.notes?.refund_row ?? "") === String(r.id));
    if (made && (made.payment_id !== p.rzp_payment_id || Number(made.amount) !== r.amount)) throw new Error("Existing refund identity mismatch");
    if (!made) {
      // a payment that isn't captured yet can't be refunded: capture it first
      const cur = await (await fetch(`${RZP}/payments/${p.rzp_payment_id}`, { headers: { Authorization: AUTH } })).json().catch(() => ({}));
      if (cur?.status === "authorized") {
        await fetch(`${RZP}/payments/${p.rzp_payment_id}/capture`, {
          method: "POST", headers: { Authorization: AUTH, "Content-Type": "application/json" },
          body: JSON.stringify({ amount: p.amount, currency: "INR" }),
        });
      }
      const res = await fetch(`${RZP}/payments/${p.rzp_payment_id}/refund`, {
        method: "POST", headers: { Authorization: AUTH, "Content-Type": "application/json" },
        body: JSON.stringify({ amount: r.amount, speed: "normal", receipt: `rf_${r.id}`,
          notes: { refund_row: String(r.id), reason: r.reason.slice(0, 200), request_id: p.request_id ? String(p.request_id) : "" } }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status >= 500) throw new Error(errText(j, res.status));   // Razorpay may still have made it: not a sure failure
      if (!res.ok) return fail(errText(j, res.status));
      made = j;
    }
    const processed = made.status === "processed";
    await admin.from("refunds").update({
      rzp_refund_id: made.id, rzp_status: made.status, error: null,
      ...(processed ? { status: "processed", processed_at: new Date().toISOString() } : {}),
    }).eq("id", r.id).eq("status", "processing");   // the webhook may already have finished it
    await log(processed ? "processed" : "sent", r.id,
      `Refund #${r.id} ${processed ? "processed" : "accepted"} by Razorpay (${made.id}), Rs ${(r.amount / 100).toFixed(2)}`,
      { rzp_refund_id: made.id, rzp_status: made.status, amount: r.amount, payment_id: r.payment_id });
    return "ok";
  } catch (e) {
    // network trouble or a Razorpay 5xx: leave it "processing"; the webhook, or "Check again" in the Payments tab
    // (which first looks for a Razorpay refund with this row's id), settles it
    await admin.from("refunds").update({ error: `Not confirmed yet: ${(e as Error).message}`.slice(0, 300) }).eq("id", r.id);
    return "skipped";
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  if (!HOOK || !safeEqual(req.headers.get("x-push-secret") ?? "", HOOK)) return new Response("Forbidden", { status: 403 });
  if (!KEY_ID || !KEY_SECRET || !canUsePaymentKey(SUPABASE_URL, KEY_ID)) return new Response("Payments aren't set up", { status: 503 });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* ignore */ }
  const refundId = Number(body.refund_id) || 0, requestId = Number(body.request_id) || 0;
  if (!refundId && !requestId) return new Response("Missing refund_id or request_id", { status: 400 });

  let rows: Refund[] = [];
  if (refundId) {
    const { data } = await admin.from("refunds").select("id, payment_id, amount, reason, source").eq("id", refundId).eq("status", "processing");
    rows = data ?? [];
  } else {
    // the database trigger made exactly these rows at decline/cancel time
    const { data: pays } = await admin.from("payments").select("id").eq("request_id", requestId);
    const ids = (pays ?? []).map((p) => p.id);
    if (ids.length) {
      const { data } = await admin.from("refunds").select("id, payment_id, amount, reason, source")
        .in("payment_id", ids).eq("source", "auto").eq("status", "processing").is("sent_at", null);
      rows = data ?? [];
    }
  }
  let ok = 0, failed = 0;
  for (const r of rows) { const s = await sendOne(r); if (s === "ok") ok++; else if (s === "failed") failed++; }
  // refunds_sync updates member-visible status only after the provider reports processed/failed.
  return new Response(JSON.stringify({ ok, failed }), { headers: { "content-type": "application/json" } });
});
