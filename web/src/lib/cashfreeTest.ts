"use client";
import { CONFIG, IS_STAGING } from "./config";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaidSeat } from "./razorpay";

type Factory = (opts: { mode: "sandbox" }) => {
  checkout(opts: { paymentSessionId: string; redirectTarget: "_modal" }): Promise<{ error?: unknown; paymentDetails?: unknown }>;
};
const sdk = () => (window as unknown as { Cashfree?: Factory }).Cashfree;
let loading: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  if (sdk()) return Promise.resolve();
  if (!loading) loading = new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js"; s.async = true;
    const failed = () => { clearTimeout(timer); s.remove(); loading = null; fail(new Error("Couldn’t load checkout. Check your connection and retry.")); };
    const timer = setTimeout(failed, 15000);
    s.onload = () => { clearTimeout(timer); if (sdk()) ok(); else failed(); };
    s.onerror = failed;
    document.head.appendChild(s);
  });
  return loading;
}

const checkouts = new Set<string>();

type Result = { request?: PaidSeat; session?: string; order_id?: string; amount?: number };
export async function cashfreeTest(client: SupabaseClient, selection: { plan_ref: string; request_id: number }) {
  if (!IS_STAGING || CONFIG.supabaseUrl.replace(/\/$/, "") !== "https://xzpujadspyhrtassekkd.supabase.co")
    throw new Error("Cashfree test checkout is staging only.");
  const { plan_ref, request_id } = selection;
  const scope = plan_ref + ":" + request_id;
  if (checkouts.has(scope)) throw new Error("Checkout already open.");
  checkouts.add(scope);
  async function call(order_id?: string): Promise<Result> {
    const { data, error } = await client.functions.invoke("cashfree-sandbox", {
      body: { action: order_id ? "status" : "order", plan_ref, request_id, order_id },
    });
    if (error || !data) {
      const detail = await error?.context?.json?.().catch(() => null);
      throw new Error(detail?.error || "Cashfree sandbox unavailable. No live payment will be taken.");
    }
    return data;
  }
  try {
    const order = await call();
    if (order.request?.paid_at) return { seat: order.request, dismissedAmount: null };
    if (!order.session || !order.order_id) throw new Error("Test checkout unavailable.");
    await loadCheckout();
    const factory = sdk();
    if (!factory) throw new Error("Cashfree could not load.");
    const result = await factory({ mode: "sandbox" }).checkout({ paymentSessionId: order.session, redirectTarget: "_modal" })
      .catch(() => ({ error: true, paymentDetails: undefined }));
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 1200));
      const verified = await call(order.order_id);
      if (verified.request?.paid_at) return { seat: verified.request, dismissedAmount: null };
      if (!result?.paymentDetails) break;
    }
    if (result?.error || result?.paymentDetails) throw new Error("Test payment unconfirmed. Check Your Plans before retrying.");
    return { seat: null, dismissedAmount: order.amount ?? null };
  } finally { checkouts.delete(scope); }
}
