import type { MetadataRoute } from "next";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { DECKS, PARTY } from "@/lib/games";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  if (IS_STAGING) return [];
  const pages = ["", "events/", "swipe/", "games/", "past/", "host/", "about/", "safety/", "merch/", "partners/"]
    .map((p) => ({ url: `${CONFIG.siteUrl}/${p}`, changeFrequency: "daily" as const, priority: p ? 0.7 : 1 }));
  const games = [...new Set([...DECKS, ...PARTY].map((g) => g.id))]
    .map((id) => ({ url: `${CONFIG.siteUrl}/game/?id=${encodeURIComponent(id)}`, changeFrequency: "monthly" as const, priority: 0.5 }));
  return [...pages, ...games];
}
