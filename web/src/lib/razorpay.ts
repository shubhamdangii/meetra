"use client";
// Razorpay Checkout (UPI / QR, cards, netbanking, wallets). The order is created and the payment
// verified by our `payments` edge function; the key secret never reaches the browser.
import type { SupabaseClient } from "@supabase/supabase-js";
import { IS_STAGING } from "./config";

export const RAZORPAY_TEST_EVENT_TITLE = "QA Razorpay Test Checkout";
export const isRazorpayTestUser = (email?: string) => IS_STAGING && email === "qa-u@example.invalid";

type Order = { key_id: string; order_id: string; amount: number; currency: string; name: string; description: string };
type RzpResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RzpCtor = new (opts: Record<string, unknown>) => { open: () => void; on: (ev: string, cb: (r: { error?: { description?: string } }) => void) => void };
export type PaidSeat = { id: number; status: string; party_size: number; paid_at?: string | null };
type SeatCheckout = { seat: PaidSeat; dismissedAmount: null } | { seat: null; dismissedAmount: number | null };

let loading: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  if ((window as unknown as { Razorpay?: RzpCtor }).Razorpay) return Promise.resolve();
  if (!loading) loading = new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.async = true;
    const failed = () => { clearTimeout(timer); s.remove(); loading = null; fail(new Error("Couldn’t load checkout. Check your connection and retry.")); };
    const timer = setTimeout(failed, 15000);
    s.onload = () => { clearTimeout(timer); if ((window as unknown as {Razorpay?:RzpCtor}).Razorpay) ok(); else failed(); };
    s.onerror = failed;
    document.head.appendChild(s);
  });
  return loading;
}

const checkouts = new Set<string>();
type Settlement = { request?: PaidSeat | null; payment_status?: string; error?: string };
async function bounded<T>(task: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([Promise.resolve(task), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Connection timed out. Check Your plans before retrying.")), 20000); })]); }
  finally { clearTimeout(timer!); }
}
function paidResult(data: Settlement | null): PaidSeat | null {
  if (data?.payment_status?.startsWith("refund") || data?.payment_status === "partially_refunded") throw new Error("Payment recorded. Refund status: " + data.payment_status + ". Check Your plans or contact support.");
  if (data?.request?.paid_at && ["cancelled","declined"].includes(data.request.status)) throw new Error("Your booking is " + data.request.status + ". Check Your plans and refund status before paying again.");
  return data?.request?.paid_at ? data.request : null;
}

/** One active checkout per member/event. Recover the same order after a lost callback. */
export async function payForSeat(client: SupabaseClient, body: { plan_ref: string; party_size?: number; icebreaker?: string | null; price_hint?: number; request_id: number }): Promise<SeatCheckout> {
  if (!IS_STAGING) {
    throw new Error("Online checkout is paused. Wait for official Minglos payment instructions. If you already paid, do not pay again.");
  }
  const identity = await bounded(client.auth.getUser());
  if (!identity.data.user || !isRazorpayTestUser(identity.data.user.email)) {
    throw new Error("Razorpay test checkout is unavailable for this account.");
  }
  const scope = identity.data.user.id + ":" + body.plan_ref;
  if (checkouts.has(scope)) throw new Error("A checkout is already open for this event.");
  checkouts.add(scope);
  const storageKey = "mt-checkout:" + scope;
  const savedOrder = () => { try { return sessionStorage.getItem(storageKey); } catch { return null; } };
  const remember = (id: string | null) => { try { if (id) sessionStorage.setItem(storageKey,id); else sessionStorage.removeItem(storageKey); } catch { /* blocked storage */ } };
  const status = async (id: string) => {
    const result = await bounded(client.functions.invoke("payments", {body:{action:"status",order_id:id}}));
    if (result.error) throw new Error("Payment status is unconfirmed. Check Your plans before retrying.");
    const data = result.data as Settlement;
    if (data?.error) throw new Error(data.error);
    if (data?.payment_status === "refunded") remember(null);
    return data;
  };
  try {
    const previous = savedOrder();
    if (previous) { const data = await status(previous); const seat = paidResult(data); if (seat) { remember(null); return { seat, dismissedAmount: null }; } }
    const {price_hint: _hint, ...selection} = body;
    const { data, error } = await bounded(client.functions.invoke("payments", { body: { action: "order", ...selection } }));
    const order = data as Order & { error?: string };
    if (error || !order?.order_id) throw new Error(order?.error || (await readError(error)) || "Couldn't start the payment");
    if (!/^rzp_test_[A-Za-z0-9]+$/.test(order.key_id) || !/^order_[A-Za-z0-9]+$/.test(order.order_id) ||
        order.currency !== "INR" || !Number.isSafeInteger(order.amount) || order.amount < 1) {
      throw new Error("The provider did not return a valid Razorpay test order.");
    }
    remember(order.order_id);
    // Another tab or a previous attempt may already have paid this same order.
    const existing = paidResult(await status(order.order_id));
    if (existing) { remember(null); return { seat: existing, dismissedAmount: null }; }
    await loadCheckout();
    const Razorpay = (window as unknown as { Razorpay: RzpCtor }).Razorpay;
    const seat = await new Promise<PaidSeat | null>((resolve, reject) => {
      let verifying = false, settled = false, lastFailure = "";
      const succeed = (value: PaidSeat | null) => { settled = true; resolve(value); };
      const fail = (e: unknown) => { settled = true; reject(e instanceof Error ? e : new Error("Payment confirmation pending. Check Your plans.")); };
      const rzp = new Razorpay({
        key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
        name: order.name, description: order.description, theme: { color: "#234a85" },
        modal: {confirm_close:true, ondismiss:async()=>{
          if (verifying || settled) return; verifying = true;
          try { const paid = paidResult(await status(order.order_id)); if (paid) succeed(paid); else if (lastFailure) fail(new Error(lastFailure)); else succeed(null); }
          catch(e) { fail(e); }
        }},
        handler:async(r:RzpResponse)=>{
          if (verifying || settled) return; verifying = true;
          try {
            const v = await bounded(client.functions.invoke("payments", {body:{action:"verify",order_id:order.order_id,payment_id:r.razorpay_payment_id,signature:r.razorpay_signature}}));
            const paid = v.error ? null : paidResult(v.data as Settlement);
            if (paid) return succeed(paid);
            const recovered = paidResult(await status(order.order_id));
            if (recovered) return succeed(recovered);
            fail(new Error(`Payment confirmation pending. Check Your plans before paying again. Reference: ${r.razorpay_payment_id}`));
          } catch(e) { fail(e); }
        },
      });
      rzp.on("payment.failed", r=>{lastFailure=r.error?.description || "Payment attempt failed. Check Your plans before retrying.";});
      rzp.open();
    });
    if (seat) {
      remember(null);
      return { seat, dismissedAmount: null };
    }
    const amount = order.currency === "INR" && Number.isSafeInteger(order.amount) && order.amount > 0 ? order.amount : null;
    return { seat: null, dismissedAmount: amount };
  } finally { checkouts.delete(scope); }
}

async function readError(e: unknown): Promise<string | null> {
  const ctx = (e as { context?: Response } | null)?.context;
  try { const j = await ctx?.json(); return j?.error ?? null; } catch { return null; }
}

export const rupees = (paise: number | null | undefined) => (paise == null ? "" : `₹${(paise / 100).toLocaleString("en-IN")}`);
