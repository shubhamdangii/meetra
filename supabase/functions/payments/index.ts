// Authenticated checkout. Database RPCs own amounts, cutoff, order reuse and atomic settlement.
import { admin, anonClient, cors, json } from "../_shared/common.ts";
const KEY_ID = Deno.env.get("RAZORPAY_KEY_ID") ?? "";
const KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";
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
    if (body.action === "order") return json(req, { error: "Online checkout is paused. Wait for official Minglos payment instructions. If you already paid, do not pay again." }, 409);
    if (body.action === "verify" || body.action === "status") {
      const orderId = String(body.order_id ?? "");
      if (!/^order_[A-Za-z0-9]+$/.test(orderId)) return json(req,{error:"Invalid order"},400);
      const { data: pay, error: lookupError } = await admin.from("payments").select("*").eq("rzp_order_id",orderId).eq("user_id",me.id).single();
      if (lookupError || !pay) return json(req,{error:"Payment not found"},404);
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
