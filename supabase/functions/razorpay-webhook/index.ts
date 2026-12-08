// Razorpay webhook: keeps payment and refund status in step with Razorpay.
// Razorpay calls it (no login). Every call is checked with X-Razorpay-Signature = HMAC-SHA256(raw body, webhook secret),
// and each event id is stored once in public.payment_events (repeats are ignored).
// Events: payment.captured, payment.failed, refund.created, refund.processed, refund.failed.
// Secret: RAZORPAY_WEBHOOK_SECRET (set in Razorpay Dashboard > Webhooks, and in Supabase secrets). Never in the website.
import { admin, safeEqual } from "../_shared/common.ts";

const SECRET = Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "";
const ok = (msg = "ok") => new Response(msg, { status: 200 });

async function hmacHex(msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const cut = (v: unknown, n: number) => (v == null || v === "" ? null : String(v).slice(0, n));
const rs = (paise: number) => `Rs ${(Number(paise) / 100).toFixed(2)}`;

// supabase-js returns errors instead of throwing: throw, so Razorpay is told to retry
function must<T extends { error: { message: string } | null }>(res: T): T { if (res.error) throw new Error(res.error.message); return res; }

async function log(action: string, entity: string, id: string, summary: string, details: Record<string, unknown>) {
  await admin.from("audit_log").insert({ actor_name: "Razorpay", action, entity, entity_id: id, summary: summary.slice(0, 300), details });
}

// deno-lint-ignore no-explicit-any
async function onPayment(event: string, p: any) {
  const { data: pay } = await admin.from("payments").select("id, status, rzp_payment_id").eq("rzp_order_id", String(p.order_id ?? "")).maybeSingle();
  if (!pay) return;   // not one of our orders
  const extra = { method: cut(p.method, 40), rzp_email: cut(p.email, 200), rzp_contact: cut(p.contact, 40) };
  if (event === "payment.captured") {
    const captured = must(await admin.rpc("payment_finalize_capture", {
      p_order:String(p.order_id),p_payment:String(p.id),p_amount:Number(p.amount),p_currency:String(p.currency),
      p_meta:{method:p.method,email:p.email,contact:p.contact},
    }));
    if (captured.data?.refund_id) {
      const secret = Deno.env.get("PUSH_HOOK_SECRET");
      if (!secret) throw new Error("Refund dispatch pending");
      must(await admin.functions.invoke("pay-refund", {body:{refund_id:captured.data.refund_id},headers:{"x-push-secret":secret}}));
    }
  } else if (event === "payment.failed") {
    // a failed try; the member may still pay the same order again, so only a not-yet-paid order is marked failed
    if (pay.status === "created" || pay.status === "failed") {
      must(await admin.from("payments").update({ ...extra, status: "failed", error_reason: cut([p.error_description, p.error_reason].filter(Boolean).join(" · "), 300) }).eq("id", pay.id).in("status", ["created","failed"]));
    }
  }
}

// Payment Link events are signed and identify both the unique link and captured payment.
// deno-lint-ignore no-explicit-any
async function onLinkPaid(link: any, p: any) {
  const match = /^mtl_([1-9][0-9]*)$/.exec(String(link?.reference_id ?? ""));
  if (!match) return; // unrelated merchant links
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id)) throw new Error("Invalid link reference");
  const {data: pay} = must(await admin.from("payments").select("id,amount,rzp_link_id,link_approval_at").eq("id",id).maybeSingle());
  if (!pay?.link_approval_at) return;
  if (link.status!=="paid" || link.currency!=="INR" || link.amount!==pay.amount || link.amount_paid!==pay.amount ||
      link.accept_partial!==false || !/^plink_[A-Za-z0-9]+$/.test(String(link.id)) ||
      (pay.rzp_link_id && pay.rzp_link_id!==link.id) || p?.status!=="captured" || p.amount!==pay.amount || p.currency!=="INR" || (link.order_id && p.order_id!==link.order_id))
    throw new Error("Payment link details do not match");
  const result = must(await admin.rpc("payment_finalize_link",{p_id:id,p_link:link.id,p_order:p.order_id,
    p_payment:p.id,p_amount:p.amount,p_currency:p.currency,p_meta:{method:p.method,email:p.email,contact:p.contact}}));
  if (result.data?.refund_id) {
    const secret = Deno.env.get("PUSH_HOOK_SECRET");
    if (!secret) throw new Error("Refund dispatch pending");
    const refund = must(await admin.functions.invoke("pay-refund",{body:{refund_id:result.data.refund_id},headers:{"x-push-secret":secret}}));
    if (refund.data?.failed) throw new Error("Refund needs attention");
  }
}

// deno-lint-ignore no-explicit-any
async function onRefund(event: string, r: any) {
  const map: Record<string, string> = { "refund.created": "processing", "refund.processed": "processed", "refund.failed": "failed" };
  const next = map[event]; if (!next) return;
  const rowId = Number(r?.notes?.refund_row) || 0;
  let q = admin.from("refunds").select("id, status, amount, payment_id").limit(1);
  q = rowId ? q.or(`rzp_refund_id.eq.${String(r.id).replace(/[^A-Za-z0-9_]/g, "")},id.eq.${rowId}`) : q.eq("rzp_refund_id", String(r.id));
  const { data: rows } = must(await q);
  let row = rows?.[0];
  if (!row) {
    // made outside the dashboard (e.g. in the Razorpay dashboard): record it once it is final, so balances stay right
    // (refund.created is skipped: an open admin refund on the same payment would block a second "processing" row)
    if (next === "processing") return;
    const { data: pay } = await admin.from("payments").select("id").eq("rzp_payment_id", String(r.payment_id ?? "")).maybeSingle();
    if (!pay) return;
    const { data: ins, error } = await admin.from("refunds").insert({
      payment_id: pay.id, amount: Number(r.amount), reason: "Made in the Razorpay dashboard", source: "razorpay",
      status: next, rzp_refund_id: String(r.id), rzp_status: cut(r.status, 40), decided_at: new Date().toISOString(), sent_at: new Date().toISOString(),
      processed_at: next === "processed" ? new Date().toISOString() : null,
    }).select("id, status, amount, payment_id").single();
    if (error?.code === "23505") return;   // recorded already (same Razorpay refund id)
    if (error) { await log("error", "refund", String(r.id), `Razorpay refund ${r.id} could not be recorded: ${error.message}`, { refund: r }); return; }
    await log(next, "refund", String(ins.id), `Refund #${ins.id} (${rs(r.amount)}) made in the Razorpay dashboard: ${next}`, { rzp_refund_id: r.id });
    return;
  }
  // never move a finished refund backwards (events can arrive out of order)
  if (row.status === "processed" || row.status === "rejected") return;
  if (row.status === "failed" && next !== "processed") return;
  const upd: Record<string, unknown> = { rzp_refund_id: String(r.id), rzp_status: cut(r.status, 40) };
  if (next !== "processing") upd.status = next;
  if (next === "processed") upd.processed_at = new Date().toISOString();
  if (next === "failed") upd.error = "Razorpay says the refund failed";
  if (next === "processed") upd.error = null;
  must(await admin.from("refunds").update(upd).eq("id", row.id).not("status", "in", "(processed,rejected)"));
  if (next !== "processing") await log(next, "refund", String(row.id), `Refund #${row.id} ${next} at Razorpay (${r.id}), ${rs(row.amount)}`, { rzp_refund_id: r.id, rzp_status: r.status });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  if (!SECRET) return new Response("Webhook not set up", { status: 503 });
  const raw = await req.text();
  if (!safeEqual(await hmacHex(raw), req.headers.get("x-razorpay-signature") ?? "")) return new Response("Bad signature", { status: 401 });
  // deno-lint-ignore no-explicit-any
  let body: any; try { body = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  const event = String(body?.event ?? "");
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${event}:${body?.payload?.refund?.entity?.id ?? body?.payload?.payment?.entity?.id ?? ""}:${body?.created_at ?? ""}`;
  const { error: dup } = await admin.from("payment_events").insert({ event_id: eventId.slice(0, 200), event: event.slice(0, 60), payload: body });
  if (dup?.code === "23505") return ok("already handled");   // same event again (primary key)
  if (dup) return new Response(dup.message, { status: 500 });  // Razorpay retries later
  try {
    if (event === "payment_link.paid") await onLinkPaid(body?.payload?.payment_link?.entity, body?.payload?.payment?.entity);
    if (event.startsWith("payment.") && body?.payload?.payment?.entity) await onPayment(event, body.payload.payment.entity);
    if (event.startsWith("refund.") && body?.payload?.refund?.entity) await onRefund(event, body.payload.refund.entity);
  } catch (e) {
    // let Razorpay retry: forget the event so the retry is handled
    await admin.from("payment_events").delete().eq("event_id", eventId.slice(0, 200));
    return new Response((e as Error).message, { status: 500 });
  }
  return ok();
});
