// Authenticated checkout. Database RPCs own amounts, cutoff, order reuse and atomic settlement.
import { admin, anonClient, cors, json, SUPABASE_URL } from "../_shared/common.ts";
const KEY_ID = Deno.env.get("RAZORPAY_KEY_ID") ?? "";
const KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";
const staging = SUPABASE_URL === "https://xzpujadspyhrtassekkd.supabase.co";
const configuredTestPlan = Deno.env.get("RAZORPAY_TEST_PLAN_REF") ?? "";
const testTitle = "QA Razorpay Test Checkout";
const planRefPattern = /^[a-z0-9][a-z0-9-]{2,120}$/;
const testCheckout = staging && /^rzp_test_[A-Za-z0-9]+$/.test(KEY_ID);
const RZP = "https://api.razorpay.com/v1";
const auth = "Basic " + btoa(`${KEY_ID}:${KEY_SECRET}`);
const provider = (path: string, init: RequestInit = {}) => fetch(`${RZP}${path}`, {
  ...init, headers: { Authorization: auth, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000),
});
async function hmacHex(msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(KEY_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameHex(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function resolveTestPlan(): Promise<string | null> {
  if (configuredTestPlan) return planRefPattern.test(configuredTestPlan) ? configuredTestPlan : null;
  const { data, error } = await admin.from("custom_plans").select("plan_ref")
    .eq("title", testTitle).eq("status", "approved").eq("is_active", true).is("deleted_at", null).limit(2);
  if (error) throw error;
  return data?.length === 1 && planRefPattern.test(data[0].plan_ref) ? data[0].plan_ref : null;
}
async function settle(payment: Record<string, unknown>) {
  const { data, error } = await admin.rpc("payment_finalize_capture", {
    p_order: payment.order_id, p_payment: payment.id, p_amount: payment.amount,
    p_currency: payment.currency, p_meta: {method: payment.method, email: payment.email, contact: payment.contact},
  });
  if (error) throw error;
  if (data?.refund_id) {
    const secret = Deno.env.get("PUSH_HOOK_SECRET");
    if (!secret) throw new Error("Refund dispatch pending");
    const refund = await admin.functions.invoke("pay-refund", {body:{refund_id:data.refund_id},headers:{"x-push-secret":secret}});
    if (refund.error || refund.data?.failed) throw new Error("Refund needs attention");
  }
  return data;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "Use POST" }, 405);
  if (!KEY_ID || !KEY_SECRET) return json(req, { error: "Payments aren't set up yet" }, 503);
  try {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: who, error: authError } = await anonClient().auth.getUser(jwt);
    if (authError || !who?.user) return json(req, { error: "Please log in again" }, 401);
    const { data: me } = await admin.from("users").select("id,display_name,is_banned").eq("auth_id", who.user.id).single();
    if (!me || me.is_banned) return json(req, { error: "Account not available" }, 403);
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json(req, { error: "Invalid request" }, 400); }
    if (staging && (!testCheckout || who.user.email !== "qa-u@example.invalid")) {
      return json(req, { error: "Razorpay test checkout is unavailable for this account." }, 403);
    }
    const testPlan = testCheckout ? await resolveTestPlan() : null;
    if (body.action === "test-availability" && staging) {
      return json(req, { available: !!testPlan && body.plan_ref === testPlan });
    }
    if (body.action === "order") {
      if (!testPlan || body.plan_ref !== testPlan) {
        return json(req, { error: "Online checkout is paused. Wait for official Minglos payment instructions. If you already paid, do not pay again." }, 409);
      }
      const requestId = Number(body.request_id);
      const party = Number(body.party_size ?? 1);
      if (!Number.isSafeInteger(requestId) || requestId < 1 || (party !== 1 && party !== 2)) {
        return json(req, { error: "Invalid seat request or participant count." }, 400);
      }
      const { data: pay, error } = await admin.rpc("payment_reserve_checkout", {
        p_user: me.id, p_ref: testPlan, p_request: requestId, p_party: party, p_ice: null,
      });
      if (error || !pay) {
        return json(req, { error: "This seat is not eligible for checkout. Check the approval and payment deadline in Your Plans." }, 409);
      }
      let orderId = String(pay.rzp_order_id);
      if (orderId.startsWith("pending_")) {
        const receipt = `minglos_test_${pay.id}`;
        const response = await provider("/orders", {
          method: "POST", body: JSON.stringify({ amount: pay.amount, currency: "INR", receipt }),
        }).catch(() => null);
        let order = response?.ok ? await response.json() : null;
        if (!order) {
          const recovery = await provider(`/orders?receipt=${encodeURIComponent(receipt)}&count=100`);
          if (recovery.ok) {
            const list = await recovery.json();
            const matches = (list.items ?? []).filter((item: Record<string, unknown>) => item.receipt === receipt);
            if (matches.length === 1) order = matches[0];
          }
        }
        if (!order || !/^order_[A-Za-z0-9]+$/.test(String(order.id)) || order.receipt !== receipt ||
            order.amount !== pay.amount || order.currency !== "INR") {
          return json(req, { error: "Test checkout creation could not be confirmed. Retry shortly from this booking." }, 409);
        }
        const attached = await admin.rpc("payment_attach_order", { p_id: pay.id, p_user: me.id, p_order: order.id });
        if (attached.error) throw attached.error;
        orderId = order.id;
      }
      return json(req, { key_id: KEY_ID, order_id: orderId, amount: pay.amount, currency: "INR",
        name: "Minglos Test", description: "Staging seat booking · no real charge" });
    }
    if (body.action === "verify" || body.action === "status") {
      const orderId = String(body.order_id ?? "");
      if (!/^order_[A-Za-z0-9]+$/.test(orderId)) return json(req,{error:"Invalid order"},400);
      const { data: pay, error: lookupError } = await admin.from("payments").select("*").eq("rzp_order_id",orderId).eq("user_id",me.id).single();
      if (lookupError || !pay || (staging && pay.plan_ref !== testPlan)) return json(req,{error:"Payment not found"},404);
      if (["refund_pending","partially_refunded","refunded","refund_failed"].includes(pay.status)) return json(req,{payment_status:pay.status,request:null});
      let payment: Record<string, unknown>;
      if (body.action === "verify") {
        const id=String(body.payment_id??"");
        if (!/^pay_[A-Za-z0-9]+$/.test(id) || !sameHex(await hmacHex(`${orderId}|${id}`),String(body.signature??""))) return json(req,{error:"Payment could not be verified"},400);
        let response=await provider(`/payments/${id}`);
        payment=await response.json();
        if (!response.ok || payment.order_id!==orderId || payment.amount!==pay.amount || payment.currency!=="INR") return json(req,{error:"Payment details do not match"},409);
        if (payment.status === "authorized") {
          await provider(`/payments/${id}/capture`,{method:"POST",body:JSON.stringify({amount:pay.amount,currency:"INR"})});
          response=await provider(`/payments/${id}`);
          payment=await response.json();
          if (!response.ok) return json(req,{error:"Capture confirmation pending"},503);
        }
      } else {
        const response=await provider(`/orders/${orderId}/payments`);
        const result=await response.json();
        if (!response.ok) return json(req,{error:"Payment status temporarily unavailable"},503);
        payment=(result.items??[]).find((p: Record<string, unknown>)=>p.status==="captured" && p.order_id===orderId && p.amount===pay.amount && p.currency==="INR");
        if (!payment) return json(req,{payment_status:pay.status,request:null});
      }
      if (payment.status!=="captured" || payment.order_id!==orderId || payment.amount!==pay.amount || payment.currency!=="INR") return json(req,{error:"Payment capture is not confirmed"},409);
      return json(req,await settle(payment));
    }
    return json(req,{error:"Unknown action"},400);
  } catch { return json(req,{error:"Payment confirmation is temporarily unavailable. Check Your plans before paying again."},503); }
});
