"use client";
// The server creates a unique, fixed-amount hosted Razorpay Payment Link only for approved bookings.
// Browser redirects never prove payment: only the server-verified capture unlocks the booking.
import type { SupabaseClient } from "@supabase/supabase-js";
export type PaidSeat = { id: number; status: string; party_size: number; paid_at?: string | null };
type Settlement = { request?: PaidSeat | null; payment_status?: string; payment_url?: string; error?: string };
const checkouts = new Set<string>();

async function readError(e: unknown): Promise<string | null> {
  const ctx = (e as { context?: Response } | null)?.context;
  try { const j = await ctx?.json(); return j?.error ?? null; } catch { return null; }
}
async function bounded<T>(task: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([Promise.resolve(task), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Connection timed out. Check Your plans before retrying.")), 20000); })]); }
  finally { clearTimeout(timer!); }
}

export async function payForSeat(client: SupabaseClient, body: {plan_ref:string; request_id:number; price_hint?:number}): Promise<PaidSeat | null> {
  const identity = await bounded(client.auth.getUser());
  if (!identity.data.user) throw new Error("Please log in again.");
  const scope = identity.data.user.id + ":" + body.request_id;
  if (checkouts.has(scope)) throw new Error("A payment is already opening for this booking.");
  checkouts.add(scope);
  try {
    const {data,error} = await bounded(client.functions.invoke("payments",{body:{action:"link",plan_ref:body.plan_ref,request_id:body.request_id}}));
    const result = data as Settlement | null;
    if (error || result?.error) throw new Error(result?.error || await readError(error) || "Couldn't open payment link.");
    if (result?.payment_status?.startsWith("refund") || result?.payment_status==="partially_refunded")
      throw new Error("Payment recorded. Check Your plans for refund status.");
    if (result?.request?.paid_at && ["approved","attended"].includes(result.request.status)) return result.request;
    if (!result?.payment_url || !/^https:\/\/(rzp\.io|razorpay\.me)\//.test(result.payment_url))
      throw new Error("Payment link is unavailable. Check Your plans before retrying.");
    window.location.assign(result.payment_url);
    return null;
  } finally { checkouts.delete(scope); }
}

/** The redirect's parameters are only lookup hints; the edge function fetches the provider's actual status. */
export async function verifyReturnedLink(client:SupabaseClient, linkId:string):Promise<Settlement> {
  const {data,error}=await bounded(client.functions.invoke("payments",{body:{action:"link_status",link_id:linkId}}));
  if(error || !data || data.error) throw new Error(data?.error || await readError(error) || "Payment confirmation pending.");
  return data as Settlement;
}

export const rupees = (paise: number | null | undefined) => (paise == null ? "" : `₹${(paise / 100).toLocaleString("en-IN")}`);
