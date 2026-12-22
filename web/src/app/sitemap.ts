import { existsSync } from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { gamePages, getPublicHosts, getPublicMemories } from "@/lib/content-seo.server";
import { getPublicEventSeo, getPublicMeetupCities } from "@/lib/event-seo.server";
import { eventAlbumPhotos, GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import { cityPageGroups } from "@/lib/city-seo";
import { MERCH } from "@/lib/merch";
import { PUBLIC_PAGES, gamePath, merchPath } from "@/lib/public-pages";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (IS_STAGING) return [];
  const [events, cities, hosts, memories] = await Promise.all([
    getPublicEventSeo(), getPublicMeetupCities(), getPublicHosts(), getPublicMemories(),
  ]);
  const paths = [
    "/terms/", "/privacy/", "/refunds/", "/delivery/", "/contact/",
    ...Object.values(PUBLIC_PAGES).map(p => p.path).filter(path => path !== "/santa/"),
    ...SEARCH_GUIDES.map(guide => guidePath(guide.slug)),
    ...cities.flatMap(city => [`/meetups/${city.slug}/`, ...cityPageGroups(city.events, city.slug).map(group => `/meetups/${city.slug}/${group.slug}/`)]),
    ...gamePages.map(({ id }) => gamePath(id)),
    ...MERCH.map(({ id }) => merchPath(id)),
    ...hosts.map(({ path }) => path),
    ...memories.map(({ path }) => path),
  ];
  // Use publicly visible artwork only. Remote covers are omitted from the image
  // sitemap until their storage origin can be verified in Search Console.
  const images = new Map<string, string[]>();
  const addImage = (page: string, source?: string) => {
    if (!source) return;
    const url = new URL(source, CONFIG.siteUrl);
    if (url.origin !== CONFIG.siteUrl || url.pathname === "/og.png" || url.search || url.hash) return;
    const publicDir = path.resolve("public");
    const file = path.resolve(publicDir, "." + decodeURIComponent(url.pathname));
    if (!file.startsWith(publicDir + path.sep) || !existsSync(file)) return;
    images.set(page, [...new Set([...(images.get(page) ?? []), url.href])]);
  };
  for (const page of Object.values(PUBLIC_PAGES)) addImage(page.path, page.source);
  // Only the team-published public recap album; never private attendee albums.
  for (const photo of eventAlbumPhotos(GOURANSH_LIVE_PLAN_REF)) addImage(PUBLIC_PAGES["gouransh-live"].path, photo);
  for (const game of gamePages) addImage(gamePath(game.id), `/images/games/${game.id}.webp`);
  for (const item of MERCH) addImage(merchPath(item.id), `/images/merch/${item.id}-cover.webp`);
  for (const memory of memories) addImage(memory.path, memory.source);
  for (const city of cities) {
    for (const event of city.events) addImage(`/meetups/${city.slug}/`, event.image);
    for (const group of cityPageGroups(city.events, city.slug))
      for (const event of group.events) addImage(`/meetups/${city.slug}/${group.slug}/`, event.image);
  }
  for (const event of events) addImage(event.path, event.image);
  return [
    ...new Set(paths),
  ].map(path => ({ url: CONFIG.siteUrl + path, images: images.get(path)?.slice(0, 1000) })).concat(events.map(event => ({
    url: CONFIG.siteUrl + event.path, images: images.get(event.path), lastModified: event.lastModified ?? undefined,
  })));
}
