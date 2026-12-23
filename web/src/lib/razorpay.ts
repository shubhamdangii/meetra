"use client";
// Online checkout is intentionally paused. Keep the formatting/type exports
// for historic payments, refunds, and callers until a verified gateway is enabled.
import type { SupabaseClient } from "@supabase/supabase-js";
export type PaidSeat = { id: number; status: string; party_size: number; paid_at?: string | null };
type SeatCheckout = { seat: PaidSeat; dismissedAmount: null } | { seat: null; dismissedAmount: number | null };
export async function payForSeat(_client: SupabaseClient, _body: { plan_ref: string; party_size?: number; icebreaker?: string | null; price_hint?: number; request_id: number }): Promise<SeatCheckout> {
  throw new Error("Online checkout is paused. Check Your Plans for official Minglos payment instructions.");
}
export const rupees = (paise: number | null | undefined) => (paise == null ? "" : `₹${(paise / 100).toLocaleString("en-IN")}`);
