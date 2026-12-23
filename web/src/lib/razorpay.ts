"use client";
// New online checkout is paused; keep the formatter and fail closed for any stale callers.
import type { SupabaseClient } from "@supabase/supabase-js";
export type PaidSeat = { id: number; status: string; party_size: number; paid_at?: string | null };
type SeatCheckout = { seat: PaidSeat; dismissedAmount: null } | { seat: null; dismissedAmount: number | null };
export async function payForSeat(_client: SupabaseClient, _body: { plan_ref: string; party_size?: number; icebreaker?: string | null; price_hint?: number; request_id: number }): Promise<SeatCheckout> {
  throw new Error("Online checkout is paused. Wait for official Minglos payment instructions. If you already paid, do not pay again.");
}
export const rupees = (paise: number | null | undefined) => (paise == null ? "" : `₹${(paise / 100).toLocaleString("en-IN")}`);
