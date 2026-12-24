import { cache } from "react";
import { createHash } from "node:crypto";
import type { PublicVenue } from "./public-venue";
import { citySeoTopics } from "./city-topics";
import { CONFIG } from "./config";
import { bookingPriceText, bookingPriceLabel, bookingState, buildEvents, customPlanId, isDiscoveryEvent, runningCover, startOfToday, startsAt, endsAt, type CustomPlan } from "./events";
import { publicAreaLabel } from "./geo";
import { indexedEventPath, isPublicEventId, readableEventSegment } from "./public-event-path";
import { OPEN_GRAPH, TWITTER, pageMeta } from "./seo";
import { compactSearchDescription } from "./search-description";
import { eventOfferAvailability, eventOfferValidFrom } from "./event-offer-seo";
import { pastEventPhoto } from "./pastEventPhotos";

type CityRow = { slug: string; name: string };
type PublishedPlan = CustomPlan & { updated_at: string | null; approved_at: string | null };
type Verification = { plan_ref: string; ready: boolean; completed: boolean };

export async function readPublicRows<T>(resource: string, params?: URLSearchParams): Promise<T[]> {
  const url = new URL(`${CONFIG.supabaseUrl}/rest/v1/${resource}`);
  if (params) url.search = params.toString();
  const rows: T[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const res = await fetch(url, {
      headers: { apikey: CONFIG.supabaseAnonKey, Range: `${offset}-${offset + pageSize - 1}` },
      cache: "force-cache",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Could not export public SEO catalogue (${resource}, HTTP ${res.status})`);
    const page: T[] = await res.json();
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export const getPastPhotoCovers = cache(async () => {
  const rows = await readPublicRows<{ plan_ref: string; cover: string | null }>("rpc/photo_diaries", new URLSearchParams({ order: "plan_ref.asc" }));
  return new Map(rows.map(row => [row.plan_ref, row.cover]));
});

export const getEventSlugs = cache(async () => {
  const rows = await readPublicRows<{ plan_id: number; slug: string }>("event_public_links", new URLSearchParams({
    select: "plan_id,slug", order: "plan_id.asc",
  }));
  return new Map(rows.map(row => [row.plan_id, row.slug]));
});

/** The existing public RPC exposes aggregate counts only, not guest or booking identities. */
async function publicSeatCounts(refs: string[]) {
  const counts = new Map<string, number>();
  for (let i = 0; i < refs.length; i += 300) {
    const batch = refs.slice(i, i + 300);
    try {
      const response = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/plan_counts`, {
        method: "POST", headers: { apikey: CONFIG.supabaseAnonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ p_refs: batch }), cache: "force-cache", signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) { console.warn("Public SEO seat counts unavailable", response.status); continue; }
      for (const row of await response.json() as { plan_ref: string; approved_seats: number }[]) {
        if (batch.includes(row.plan_ref) && Number.isFinite(row.approved_seats) && row.approved_seats >= 0) counts.set(row.plan_ref, row.approved_seats);
      }
    } catch { console.warn("Public SEO seat counts unavailable"); }
  }
  return counts;
}

export const getPublicEventSeo = cache(async () => {
  // Standard local and test builds do not depend on the production catalogue.
  if (process.env.NEXT_PUBLIC_BASE_PATH !== "") return [];
  const today = startOfToday();
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 35);
  const from = [since.getFullYear(), since.getMonth() + 1, since.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  const [plans, cities, verification, slugs, pastCovers, venues] = await Promise.all([
    readPublicRows<PublishedPlan>("custom_plans", new URLSearchParams({
      select: "id,plan_ref,title,city_slug,category,starts_on,time_label,end_label,starts_at,ends_at,area,price,price_type,status,is_active,deleted_at,blurb,event_type,image_url,updated_at,approved_at,seats,booking_closes_at",
      status: "eq.approved", deleted_at: "is.null", is_active: "eq.true", starts_on: `gte.${from}`, order: "id.asc",
    })),
    readPublicRows<CityRow>("cities", new URLSearchParams({ select: "slug,name", is_live: "eq.true", order: "slug.asc" })),
    // Read the same public verification flags the live event page uses.
    readPublicRows<Verification>("rpc/event_catalog_verification", new URLSearchParams({ order: "plan_ref.asc" })),
    getEventSlugs(),
    getPastPhotoCovers(),
    readPublicRows<PublicVenue & { plan_id: number }>("event_public_venues", new URLSearchParams({ select: "plan_id,venue_name,street_address,locality,region,postal_code", order: "plan_id.asc" })),
  ]);
  const venueByPlan = new Map(venues.map(({ plan_id, ...venue }) => [plan_id, venue]));
  const plansByRef = new Map(plans.map(plan => [customPlanId(plan), plan]));
  const cityNames = new Map(cities.map(city => [city.slug, city.name]));
  const flags = new Map(verification.map(row => [row.plan_ref, row]));
  const { all } = buildEvents(today, plans, new Set(), [...cityNames.keys()]);
  const now = Date.now();
  const counts = await publicSeatCounts(all.filter(e => isDiscoveryEvent(e) && isPublicEventId(e.id) && endsAt(e).getTime() > now).map(e => e.id));
  return all.flatMap(event => {
    const city = cityNames.get(event.city);
    if (!city || !isDiscoveryEvent(event) || !isPublicEventId(event.id)) return [];
    const start = startsAt(event);
    const end = endsAt(event);
    if (!(end.getTime() > start.getTime())) return [];
    const ended = end.getTime() <= now;
    const verified = flags.get(event.id);
    if (ended && !verified?.completed) return [];
    const date = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric",
      hour: "numeric", minute: "2-digit", hour12: true,
    }).format(start);
    const area = publicAreaLabel(event.area, city);
    const price = `${bookingPriceText(event)} ${bookingPriceLabel(event)}`;
    const detail = `${date} IST · ${area}${ended ? " · Past meetup" : ` · ${price}`}`;
    const about = (event.blurb || `A Minglos meetup in ${city} for people coming solo.`).replace(/\s+/g, " ").trim();
    // Keep the date, public area and price first so recurring dates have distinct snippets.
    const description = compactSearchDescription(`${detail}. ${about}`);
    const plan = plansByRef.get(event.id);
    const segment = plan && slugs.get(plan.id);
    if (!segment || !isPublicEventId(segment)) return [];
    const legacySegment = readableEventSegment(event.title, event.id);
    const path = indexedEventPath(segment, event.city);
    const dateLabel = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(start);
    const availability = eventOfferAvailability(event.seats, counts.get(event.id) ?? null, bookingState(event, now) === "open");
    const validFrom = eventOfferValidFrom(plan?.approved_at ?? null, start.toISOString());
    const cover = runningCover(event) || event.image;
    const image = publicSeoImage(ended ? pastEventPhoto(event.id, pastCovers.get(event.id)) || cover : cover);
    const publicVenue = !ended && verified?.ready && plan ? venueByPlan.get(plan.id) ?? null : null;
    return [{
      id: event.id, name: event.title, city, citySlug: event.city, category: event.cat, dateLabel, area, start: start.toISOString(), end: end.toISOString(),
      detail, description, about, path, segment, legacySegment, image, ended, lastModified: plan?.updated_at ?? null,
      availability, validFrom, publicVenue, verified: !!verified?.ready, price: event.priceType === "free" ? 0 : event.price, estimated: event.priceType === "estimate",
    }];
  });
});

export function publicSeoImage(image: string | null) {
  if (image?.startsWith("/") && !image.startsWith("//")) {
    const root = new URL(CONFIG.siteUrl);
    const base = root.pathname.replace(/\/+$/, "");
    const relative = base && image.startsWith(base + "/") ? image.slice(base.length) : image;
    return new URL(relative.slice(1), CONFIG.siteUrl + "/").href;
  }
  if (image?.startsWith("https://")) {
    try {
      const url = new URL(image);
      // Only use public images on the same image hosts as the live event page.
      if (!url.search && (url.origin === CONFIG.siteUrl || (url.origin === new URL(CONFIG.supabaseUrl).origin && url.pathname.startsWith("/storage/v1/object/public/")))) return url.href;
    } catch { /* use the brand image */ }
  }
  return `${CONFIG.siteUrl}/og.png`;
}

export type PublicEventSeo = Awaited<ReturnType<typeof getPublicEventSeo>>[number];

export function publicEventMetadata(event: PublicEventSeo) {
  const revision = createHash("sha256").update(`v6:${event.image}:${event.lastModified ?? ""}`).digest("hex").slice(0, 12);
  // A dedicated, price-free share poster for this one event. Keep its actual cover,
  // structured data, and booking prices unchanged; fall back if the event date changes.
  const bollytechPoster = !event.ended && event.citySlug === "bhilwara" &&
    event.segment === "bollytech-pre-new-year-party" && event.dateLabel === "26 Dec 2026";
  const shareImage = bollytechPoster
    ? `${CONFIG.siteUrl}/images/event-posters/bollytech-bhilwara-20261226-share.jpg?v=20261224-1`
    : `${CONFIG.siteUrl}${indexedEventPath(event.segment)}share.jpg?v=${revision}`;
  const meta = pageMeta({ title: `${event.name} · ${event.city} · ${event.dateLabel}`, description: event.description, path: event.path });
  return {
    ...meta,
    openGraph: { ...OPEN_GRAPH, ...meta.openGraph, images: [{ url: shareImage, alt: event.name, width: 1200, height: 630, type: "image/jpeg" }] },
    twitter: { ...TWITTER, ...meta.twitter, images: [{ url: shareImage, alt: event.name }] },
  };
}

export function publicEventSchema(event: PublicEventSeo) {
  if (!event.publicVenue || !event.verified || event.ended) return null;
  const url = CONFIG.siteUrl + event.path;
  const venue = event.publicVenue;
  return {
    "@context": "https://schema.org", "@type": "Event", "@id": url + "#event",
    name: event.name, description: event.about, url, image: [event.image],
    startDate: event.start, endDate: event.end,
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: venue.venue_name, address: { "@type": "PostalAddress", streetAddress: venue.street_address, addressLocality: venue.locality, addressRegion: venue.region, postalCode: venue.postal_code, addressCountry: "IN" } },
    organizer: { "@type": "Organization", "@id": CONFIG.siteUrl + "/#org", name: CONFIG.brand, url: CONFIG.siteUrl + "/" },
    ...(!event.estimated && Number.isFinite(event.price) && event.price >= 0
      ? { offers: { "@type": "Offer", url, price: event.price, priceCurrency: "INR", ...(event.availability ? { availability: event.availability } : {}), ...(event.validFrom ? { validFrom: event.validFrom } : {}) } }
      : {}),
  };
}

export const getPublicMeetupCities = cache(async () => {
  const groups = new Map<string, { slug: string; name: string; events: PublicEventSeo[] }>();
  for (const event of await getPublicEventSeo()) {
    if (event.ended || Date.parse(event.end) <= Date.now() || !isPublicEventId(event.citySlug)) continue;
    const group = groups.get(event.citySlug) ?? { slug: event.citySlug, name: event.city, events: [] };
    group.events.push(event);
    groups.set(event.citySlug, group);
  }
  // Keep editorial collections for enabled launch cities even when no future dates are listed.
  if (process.env.NEXT_PUBLIC_BASE_PATH === "") {
    const liveCities = await readPublicRows<CityRow>("cities", new URLSearchParams({ select: "slug,name", is_live: "eq.true", order: "slug.asc" }));
    for (const city of liveCities) if (citySeoTopics(city.slug).length && !groups.has(city.slug)) groups.set(city.slug, { ...city, events: [] });
  }
  return [...groups.values()].map(group => ({ ...group, events: group.events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start)) })).sort((a, b) => a.name.localeCompare(b.name));
});
