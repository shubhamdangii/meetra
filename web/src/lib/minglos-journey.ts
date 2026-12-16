import { isPublicEventTitle } from "./events";

export type JourneyBooking = { id: number; plan_ref: string; status: string; paid_at: string | null; refund_status: string | null };
export type JourneyEvent = {
  plan_ref: string; title: string; city_slug: string; category: string; category_other: string | null;
  starts_at: string; ends_at: string; status: string; deleted_at: string | null;
  price: number; price_type: string; emoji: string | null;
};
export type Journey = { events: JourneyEvent[]; cities: string[]; activities: { category: string; custom: string | null; count: number }[]; unavailable: number };

/** History is derived only from the signed-in member's server-returned check-ins.
 * An inactive historical city or completed unpublished event is still a memory.
 * Missing, invalid, refunded, unpaid, cancelled and test rows are not counted. */
export function buildJourney(bookings: JourneyBooking[], metadata: JourneyEvent[], now: number): Journey {
  const byRef = new Map(metadata.map(event => [event.plan_ref, event]));
  const seen = new Set<string>(), cities = new Set<string>();
  const activities = new Map<string, { category: string; custom: string | null; count: number }>();
  const events: JourneyEvent[] = [];
  let unavailable = 0;
  for (const booking of bookings) {
    if (booking.status !== "attended" || booking.refund_status != null || !booking.plan_ref || seen.has(booking.plan_ref)) continue;
    const event = byRef.get(booking.plan_ref);
    if (!event) { seen.add(booking.plan_ref); unavailable++; continue; }
    const start = Date.parse(event.starts_at), end = Date.parse(event.ends_at);
    if (event.status !== "approved" || event.deleted_at != null || !event.title.trim() || !isPublicEventTitle(event.title)
      || !Number.isFinite(start) || !Number.isFinite(end) || end < start || end > now
      || !(event.price_type === "free" || event.price === 0 || booking.paid_at)) continue;
    seen.add(booking.plan_ref);
    events.push(event);
    if (event.city_slug) cities.add(event.city_slug);
    if (event.category && event.category !== "all") {
      const custom = event.category === "other" ? event.category_other?.trim() || null : null;
      const key = JSON.stringify([event.category, custom?.toLowerCase() ?? null]);
      const existing = activities.get(key);
      activities.set(key, { category: event.category, custom, count: (existing?.count ?? 0) + 1 });
    }
  }
  events.sort((a,b) => Date.parse(b.starts_at) - Date.parse(a.starts_at) || a.plan_ref.localeCompare(b.plan_ref));
  return { events, cities: [...cities].sort(), activities: [...activities.values()].sort((a,b) => b.count - a.count || a.category.localeCompare(b.category) || (a.custom ?? "").localeCompare(b.custom ?? "")), unavailable };
}
