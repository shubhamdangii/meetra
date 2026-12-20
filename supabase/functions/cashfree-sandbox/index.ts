import { admin, anonClient, SUPABASE_URL } from "../_shared/common.ts";

const origin = "https://shubhamdangii.github.io";
const stage = "https://xzpujadspyhrtassekkd.supabase.co";
const app = Deno.env.get("CASHFREE_TEST_APP_ID");
const secret = Deno.env.get("CASHFREE_TEST_SECRET_KEY");
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

async function gateway(path: string, payload?: object) {
  const res = await fetch("https://sandbox.cashfree.com/pg/orders" + path, {
    method: payload ? "POST" : "GET",
    headers: { "x-client-id": app!, "x-client-secret": secret!, "x-api-version": "2025-01-01", "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (payload && res.status === 409) return null;
  if (!res.ok) throw new Error("Provider unavailable");
  return await res.json();
}

Deno.serve(async (req) => {
  const reply = (data: object, status = 200) => Response.json(data, { status, headers });
  const fail = (error: string, status = 409) => reply({ error }, status);
  if (req.headers.get("origin") !== origin || SUPABASE_URL.replace(/\/$/, "") !== stage) return fail("Staging only", 403);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return fail("POST required", 405);
  if (!app || !secret) return fail("Cashfree sandbox credentials pending.", 503);
  try {
    const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return fail("Sign in again.", 401);
    const { data: who, error } = await anonClient().auth.getUser(token);
    if (error || !who.user) return fail("Sign in again.", 401);
    const { data: me } = await admin.from("users").select("id,is_banned").eq("auth_id", who.user.id).single();
    if (!me || me.is_banned) return fail("Account unavailable", 403);
    const body = await req.json();
    const request = body.request_id;
    if (!Number.isSafeInteger(request) || request < 1 || typeof body.plan_ref !== "string" ||
        !/^[a-z0-9][a-z0-9-]{2,120}$/.test(body.plan_ref)) return fail("Invalid booking", 400);
    const create = body.action === "order";
    if (!create && (body.action !== "status" || !/^order_CFSTG[0-9]+$/.test(String(body.order_id)))) return fail("Invalid action", 400);
    const { data: pay, error: lookup } = create
      ? await admin.rpc("payment_reserve_checkout", { p_user: me.id, p_ref: body.plan_ref, p_request: request, p_party: 1, p_ice: null })
      : await admin.from("payments").select("*").eq("user_id", me.id).eq("rzp_order_id", body.order_id).single();
    if (lookup || !pay || pay.user_id !== me.id || pay.request_id !== request || pay.plan_ref !== body.plan_ref ||
        !Number.isSafeInteger(pay.id) || !Number.isSafeInteger(pay.amount) || pay.amount < 100)
      return fail("Check your approval and booking window in Your Plans.");
    // The existing RPCs require order_ and pay_ prefixes. Reserve a separate sandbox namespace.
    const id = "order_CFSTG" + pay.id;
    const pending = create && pay.rzp_order_id.startsWith("pending_");
    if (!pending && pay.rzp_order_id !== id) return fail("Different checkout already attached. Use a new test booking.");
    const customer = String(me.id).replaceAll("-", "");
    const created = pending ? await gateway("", {
      order_id: id, order_amount: pay.amount / 100, order_currency: "INR",
      customer_details: { customer_id: customer, customer_phone: "9999999999" },
    }) : null;
    const order = created ?? await gateway("/" + id);
    if (order.order_id !== id || order.customer_details?.customer_id !== customer ||
        order.order_currency !== "INR" || order.order_amount !== pay.amount / 100) return fail("Order mismatch.");
    if (pending) {
      const attached = await admin.rpc("payment_attach_order", { p_id: pay.id, p_user: me.id, p_order: id });
      if (attached.error || attached.data?.rzp_order_id !== id) return fail("Order could not be linked.");
    }
    if (order.order_status === "PAID") {
      const attempts = await gateway("/" + id + "/payments");
      const payment = attempts.find((p: Record<string, unknown>) => p.order_id === id &&
        p.payment_status === "SUCCESS" && p.payment_currency === "INR" && p.payment_amount === pay.amount / 100);
      if (!payment || !/^\d+$/.test(String(payment.cf_payment_id)) ||
          (typeof payment.cf_payment_id === "number" && !Number.isSafeInteger(payment.cf_payment_id))) return fail("Payment not verified yet.");
      const result = await admin.rpc("payment_finalize_capture", {
        p_order: id, p_payment: "pay_CFSTG" + payment.cf_payment_id, p_amount: pay.amount,
        p_currency: "INR", p_meta: { method: "cashfree_test" },
      });
      if (result.error || result.data?.payment_status !== "paid" || result.data.request?.id !== request ||
          !result.data.request.paid_at) return fail("Check booking or refund status in Your Plans.");
      const { status, party_size, paid_at } = result.data.request;
      return reply({ request: { id: request, status, party_size, paid_at } });
    }
    if (order.order_status !== "ACTIVE" || !order.payment_session_id) return fail("Test order is no longer active.");
    return reply({ order_id: id, amount: pay.amount, ...(create ? { session: order.payment_session_id } : {}) });
  } catch {
    return fail("Cashfree test status unavailable. Check Your Plans before retrying.", 502);
  }
});
