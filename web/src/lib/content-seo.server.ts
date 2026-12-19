import { cache } from "react";
import { IS_STAGING } from "./config";
import { DECKS, PARTY } from "./games";
import { EXTRA_GAMES } from "./extra-games";
import { MERCH } from "./merch";
import { GOURANSH_LIVE_PLAN_REF } from "./eventAlbums";
import { pastEventPhoto } from "./pastEventPhotos";
import { getPastPhotoCovers, getPublicMeetupCities, publicSeoImage, readPublicRows } from "./event-seo.server";
import { PUBLIC_PAGES, gamePath, merchPath, shareImagePath } from "./public-pages";
import { isPublicEventTitle } from "./events";
import { isPublicEventId, readableEventSegment } from "./public-event-path";
import { publicAreaLabel } from "./geo";
import { pageMeta } from "./seo";
import { GAME_SEARCH_COPY } from "./game-search-copy";
import { compactSearchDescription, memorySearchTitle } from "./search-description";
import { cityPageGroups, cityWeekendGroup } from "./city-seo";

export const gamePages = [...DECKS.map(g => ({ id: g.id, name: g.name, summary: g.blurb, group: g.for })),
  ...PARTY.map(g => ({ id: g.id, name: g.name, summary: g.line, group: g.players })),
  ...EXTRA_GAMES.map(g => ({ id: g.id, name: g.name, summary: g.line, group: g.players }))];
export const gameSeo = (game: typeof gamePages[number]) => ({
  title: GAME_SEARCH_COPY[game.id]?.title ?? `Play ${game.name} · Free party game`, description: GAME_SEARCH_COPY[game.id]?.description ?? compactSearchDescription(`${game.summary} Play with friends on Minglos. ${game.group}.`), path: gamePath(game.id),
  image: shareImagePath(`game-${game.id}`), alt: game.name,
});
export const merchSeo = (item: typeof MERCH[number]) => ({
  title: item.name + " · Drop 01", description: `${item.blurb} ${item.fit} Explore colours and sizes and join Minglos Drop 01.`, path: merchPath(item.id),
  image: shareImagePath(`merch-${item.id}`), alt: item.name,
});

type PublicHost = { id: number; name: string; city_slug: string; bio: string | null; photo_url: string | null };
export const getPublicHosts = cache(async () => {
  if (!IS_STAGING && process.env.NEXT_PUBLIC_BASE_PATH !== "") return [];
  const [hosts, cities] = await Promise.all([
    readPublicRows<PublicHost>("host_profiles", new URLSearchParams({ select: "id,name,city_slug,bio,photo_url", status: "eq.active", order: "id.asc" })),
    readPublicRows<{ slug: string; name: string }>("cities", new URLSearchParams({ select: "slug,name", is_live: "eq.true", order: "slug.asc" })),
  ]);
  const cityNames = new Map(cities.map(c => [c.slug, c.name]));
  return hosts.flatMap(host => {
    const city = cityNames.get(host.city_slug);
    const name = host.name.trim();
    if (!city || !name || !Number.isSafeInteger(host.id) || host.id < 1) return [];
    const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    const slug = stem ? `${stem}-${host.id}` : String(host.id);
    const path = `/hosts/${slug}/`;
    return [{ id: host.id, slug, name, city, path, about: host.bio?.trim() ?? "", source: publicSeoImage(host.photo_url) }];
  });
});
export const hostSeo = (host: Awaited<ReturnType<typeof getPublicHosts>>[number]) => ({
  title: `${host.name} · Meetup host in ${host.city}`,
  description: `Meet ${host.name}, a Minglos host in ${host.city}. Find their upcoming meetups and hear from past guests.`,
  path: host.path, image: shareImagePath(`host-${host.id}`), alt: host.name,
});

type MemoryPlan = { plan_ref: string; title: string; city_slug: string; area: string; starts_at: string };
export const getPublicMemories = cache(async () => {
  if (!IS_STAGING && process.env.NEXT_PUBLIC_BASE_PATH !== "") return [];
  const [plans, cities, flags, covers] = await Promise.all([
    readPublicRows<MemoryPlan>("custom_plans", new URLSearchParams({
      select: "plan_ref,title,city_slug,area,starts_at", status: "eq.approved", is_active: "eq.true",
      deleted_at: "is.null", ends_at: `lte.${new Date().toISOString()}`, order: "id.asc",
    })),
    readPublicRows<{ slug: string; name: string }>("cities", new URLSearchParams({ select: "slug,name", is_live: "eq.true", order: "slug.asc" })),
    readPublicRows<{ plan_ref: string; completed: boolean }>("rpc/event_catalog_verification", new URLSearchParams({ order: "plan_ref.asc" })),
    getPastPhotoCovers(),
  ]);
  const completed = new Set(flags.filter(row => row.completed).map(row => row.plan_ref));
  const cityNames = new Map(cities.map(row => [row.slug, row.name]));
  return plans.flatMap(({ plan_ref: id, title: name, city_slug, area, starts_at }) => {
    const city = cityNames.get(city_slug);
    if (!id || id === GOURANSH_LIVE_PLAN_REF || !city || !completed.has(id) || !isPublicEventTitle(name) || !isPublicEventId(id)) return [];
    const date = new Date(starts_at);
    if (!Number.isFinite(date.getTime())) return [];
    const segment = readableEventSegment(name, id);
    const detail = `${new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date)} IST · ${publicAreaLabel(area, city)}`;
    return [{ id, segment, name, city, citySlug: city_slug, detail, path: `/past/${segment}/`, source: publicSeoImage(pastEventPhoto(id, covers.get(id))) }];
  });
});
export const memorySeo = (memory: Awaited<ReturnType<typeof getPublicMemories>>[number]) => ({
  title: memorySearchTitle(memory.name, memory.city, memory.id),
  description: compactSearchDescription(memory.id === "x1132-delhi-20261213" ? "Revisit Minglos’s December 2026 group trip from Delhi to Jibhi, Shoja and Raghupur Fort in Himachal Pradesh. Photos and guest notes when available." : `Revisit ${memory.name} in ${memory.city}. See the meetup details, photos and guest feedback when available.`),
  path: memory.path, image: shareImagePath(`memory-${memory.id}`), alt: memory.name,
});

export function sectionMetadata(key: keyof typeof PUBLIC_PAGES) {
  const page = PUBLIC_PAGES[key];
  return pageMeta({ ...page, image: key === "home" ? undefined : shareImagePath(`section-${key}`) });
}

export const shareSources = cache(async () => new Map<string, string>([
  ...Object.entries(PUBLIC_PAGES).filter(([key]) => key !== "home").map(([key, page]): [string, string] => [`section-${key}`, page.source]),
  ...gamePages.map((game): [string, string] => [`game-${game.id}`, `/images/games/${game.id}.webp`]),
  ...MERCH.map((item): [string, string] => [`merch-${item.id}`, `/images/merch/${item.id}-cover.webp`]),
  ...(await getPublicHosts()).map((host): [string, string] => [`host-${host.id}`, host.source]),
  ...(await getPublicMeetupCities()).flatMap(city => [
    [`city-${city.slug}`, city.events[0]?.image ?? publicSeoImage(null)] as [string, string],
    ...[...cityPageGroups(city.events, city.slug), cityWeekendGroup(city.events)].map((group): [string, string] => [`city-${city.slug}-${group.slug}`, group.events[0]?.image ?? publicSeoImage(null)]),
  ]),
  ...(await getPublicMemories()).map((memory): [string, string] => [`memory-${memory.id}`, memory.source]),
]));
