import type { MetadataRoute } from "next";
import { CONFIG } from "@/lib/config";
import { gamePages, getPublicHosts, getPublicMemories } from "@/lib/content-seo.server";
import { getPublicEventSeo, getPublicMeetupCities } from "@/lib/event-seo.server";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import { cityPageGroups } from "@/lib/city-seo";
import { MERCH } from "@/lib/merch";
import { PUBLIC_PAGES, gamePath, merchPath } from "@/lib/public-pages";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [events, cities, hosts, memories] = await Promise.all([
    getPublicEventSeo(), getPublicMeetupCities(), getPublicHosts(), getPublicMemories(),
  ]);
  const paths = [
    ...Object.values(PUBLIC_PAGES).map(p => p.path).filter(path => path !== "/santa/"),
    ...SEARCH_GUIDES.map(guide => guidePath(guide.slug)),
    ...cities.flatMap(city => [`/meetups/${city.slug}/`, ...cityPageGroups(city.events, city.slug).map(group => `/meetups/${city.slug}/${group.slug}/`)]),
    ...gamePages.map(({ id }) => gamePath(id)),
    ...MERCH.map(({ id }) => merchPath(id)),
    ...hosts.map(({ path }) => path),
    ...memories.map(({ path }) => path),
  ];
  return [
    ...new Set(paths.map(path => CONFIG.siteUrl + path)),
  ].map(url => ({ url })).concat(events.map(event => ({
    url: CONFIG.siteUrl + event.path, lastModified: event.lastModified ?? undefined,
  })));
}
