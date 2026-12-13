import { cache } from "react";
import { CONFIG, IS_STAGING } from "./config";
import { bookingPriceText, bookingPriceLabel, buildEvents, customPlanId, isDiscoveryEvent, runningCover, startOfToday, startsAt, endsAt, type CustomPlan } from "./events";
import { publicAreaLabel } from "./geo";
import { indexedEventPath, isPublicEventId, readableEventSegment } from "./public-event-path";
import { OPEN_GRAPH, TWITTER, pageMeta } from "./seo";

type CityRow = { slug: string; name: string };
type PublishedPlan = CustomPlan & { updated_at: string | null };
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

export const getEventSlugs = cache(async () => {
  const rows = await readPublicRows<{ plan_id: number; slug: string }>("event_public_links", new URLSearchParams({
    select: "plan_id,slug", order: "plan_id.asc",
  }));
  return new Map(rows.map(row => [row.plan_id, row.slug]));
});

export const getPublicEventSeo = cache(async () => {
  // Standard local and test builds do not depend on the production catalogue.
  if (!IS_STAGING && process.env.NEXT_PUBLIC_BASE_PATH !== "") return [];
  const today = startOfToday();
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 35);
  const from = [since.getFullYear(), since.getMonth() + 1, since.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  const [plans, cities, verification, slugs] = await Promise.all([
    readPublicRows<PublishedPlan>("custom_plans", new URLSearchParams({
      select: "id,plan_ref,title,city_slug,category,starts_on,time_label,end_label,starts_at,ends_at,area,price,price_type,status,is_active,deleted_at,blurb,event_type,image_url,updated_at",
      status: "eq.approved", deleted_at: "is.null", is_active: "eq.true", starts_on: `gte.${from}`, order: "id.asc",
    })),
    readPublicRows<CityRow>("cities", new URLSearchParams({ select: "slug,name", is_live: "eq.true", order: "slug.asc" })),
    // Read the same public verification flags the live event page uses.
    readPublicRows<Verification>("rpc/event_catalog_verification", new URLSearchParams({ order: "plan_ref.asc" })),
    getEventSlugs(),
  ]);
  const plansByRef = new Map(plans.map(plan => [customPlanId(plan), plan]));
  const cityNames = new Map(cities.map(city => [city.slug, city.name]));
  const flags = new Map(verification.map(row => [row.plan_ref, row]));
  const { all } = buildEvents(today, plans, new Set(), [...cityNames.keys()]);
  const now = Date.now();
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
      timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short",
      hour: "numeric", minute: "2-digit", hour12: true,
    }).format(start);
    const area = publicAreaLabel(event.area, city);
    const price = `${bookingPriceText(event)} ${bookingPriceLabel(event)}`;
    const detail = `${date} IST · ${area}${ended ? " · Past meetup" : ` · ${price}`}`;
    const about = (event.blurb || `A Minglos meetup in ${city} for people coming solo.`).replace(/\s+/g, " ").trim();
    const limit = Math.max(55, 175 - detail.length);
    const excerpt = about.length > limit ? `${about.slice(0, limit - 1).replace(/\s+\S*$/, "")}…` : about;
    const plan = plansByRef.get(event.id);
    const segment = plan && slugs.get(plan.id);
    if (!segment || !isPublicEventId(segment)) return [];
    const legacySegment = readableEventSegment(event.title, event.id);
    const path = indexedEventPath(segment);
    const image = publicSeoImage(runningCover(event) || event.image);
    return [{
      id: event.id, name: event.title, city, citySlug: event.city, area, start: start.toISOString(), end: end.toISOString(),
      detail, description: `${excerpt} ${detail}.`, about, path, segment, legacySegment, image, ended, lastModified: plan?.updated_at ?? null,
      verified: !!verified?.ready, price: event.priceType === "free" ? 0 : event.price, estimated: event.priceType === "estimate",
    }];
  });
});

export function publicSeoImage(image: string | null) {
  if (image?.startsWith("/") && !image.startsWith("//")) return new URL(image.slice(1), CONFIG.siteUrl + "/").href;
  if (image?.startsWith("https://")) {
    try {
      const url = new URL(image);
      // Only use public images on the same image hosts as the live event page.
      if (!url.search && ((url.origin === new URL(CONFIG.siteUrl).origin && url.pathname.startsWith(new URL(CONFIG.siteUrl + "/").pathname)) || (url.origin === new URL(CONFIG.supabaseUrl).origin && url.pathname.startsWith("/storage/v1/object/public/")))) return url.href;
    } catch { /* use the brand image */ }
  }
  return `${CONFIG.siteUrl}/og.png`;
}

export type PublicEventSeo = Awaited<ReturnType<typeof getPublicEventSeo>>[number];

export function publicEventMetadata(event: PublicEventSeo) {
  const shareImage = `${CONFIG.siteUrl}${event.path}share.jpg`;
  const meta = pageMeta({ title: `${event.name} · ${event.city}`, description: event.description, path: event.path });
  return {
    ...meta,
    openGraph: { ...OPEN_GRAPH, ...meta.openGraph, images: [{ url: shareImage, alt: event.name, width: 1200, height: 630, type: "image/jpeg" }] },
    twitter: { ...TWITTER, ...meta.twitter, images: [shareImage] },
  };
}

export function publicEventSchema(event: PublicEventSeo) {
  const url = CONFIG.siteUrl + event.path;
  return {
    "@context": "https://schema.org", "@type": "Event", "@id": url + "#event",
    name: event.name, description: event.about, url, image: [event.image],
    startDate: event.start, endDate: event.end,
    eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: event.area, address: { "@type": "PostalAddress", addressLocality: event.city, addressCountry: "IN" } },
    organizer: { "@type": "Organization", "@id": CONFIG.siteUrl + "/#org", name: CONFIG.brand, url: CONFIG.siteUrl + "/" },
    ...(!event.estimated && Number.isFinite(event.price) && event.price >= 0
      ? { offers: { "@type": "Offer", url, price: event.price, priceCurrency: "INR" } }
      : {}),
  };
}

export const getPublicMeetupCities = cache(async () => {
  const groups = new Map<string, { slug: string; name: string; events: PublicEventSeo[] }>();
  for (const event of await getPublicEventSeo()) {
    if (event.ended || !isPublicEventId(event.citySlug)) continue;
    const group = groups.get(event.citySlug) ?? { slug: event.citySlug, name: event.city, events: [] };
    group.events.push(event);
    groups.set(event.citySlug, group);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
});
