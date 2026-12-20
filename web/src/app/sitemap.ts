import { existsSync } from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";
import { CONFIG } from "@/lib/config";
import { gamePages, getPublicHosts, getPublicMemories } from "@/lib/content-seo.server";
import { getPublicEventSeo, getPublicMeetupCities } from "@/lib/event-seo.server";
import { eventAlbumPhotos, GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import { cityPageGroups } from "@/lib/city-seo";
import { MERCH } from "@/lib/merch";
import { PUBLIC_PAGES, gamePath, merchPath } from "@/lib/public-pages";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [];
}
