import { getPublicEventSeo, getPublicMeetupCities } from "@/lib/event-seo.server";
import type { MetadataRoute } from "next";
import { CONFIG } from "@/lib/config";
import { DECKS, PARTY } from "@/lib/games";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "events/", "swipe/", "games/", "past/", "past/goransh-live/", "host/", "about/", "safety/", "merch/", "partners/"]
    .map((p) => ({ url: `${CONFIG.siteUrl}/${p}`, changeFrequency: "daily" as const, priority: p ? 0.7 : 1 }));
  const games = [...new Set([...DECKS, ...PARTY].map((g) => g.id))]
    .map((id) => ({ url: `${CONFIG.siteUrl}/game/?id=${encodeURIComponent(id)}`, changeFrequency: "monthly" as const, priority: 0.5 }));
  const events = (await getPublicEventSeo()).map(event => ({
    url: CONFIG.siteUrl + event.path,
    lastModified: event.lastModified ?? undefined,
  }));
  const cities = (await getPublicMeetupCities()).map(({ slug }) => ({ url: `${CONFIG.siteUrl}/meetups/${slug}/` }));
  return [...pages, ...cities, ...events, ...games];
}
