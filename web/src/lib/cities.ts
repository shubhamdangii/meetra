import { CONFIG } from "./config";

export type City = {
  slug: string;
  name: string;
  description: string;
  image_url: string | null;
  is_live: boolean;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  activated_at?: string | null;   // when it was last switched on (set by the database)
  is_new?: boolean;               // live and activated less than 30 days ago (worked out by the database)
};

let catalog: City[] = [];

/** Cache the database catalog for non-hook formatters, while React state drives UI updates. */
export function setCityCatalog(rows: City[]) {
  catalog = rows;
  for (const slug of Object.keys(CONFIG.cities)) delete CONFIG.cities[slug];
  for (const c of rows.filter((x) => x.is_live)) {
    CONFIG.cities[c.slug] = { name: c.name, tag: c.description, live: true, description: c.description, image_url: c.image_url, timezone: c.timezone, latitude: c.latitude, longitude: c.longitude };
  }
  if (!CONFIG.cities[CONFIG.defaultCity]?.live) CONFIG.defaultCity = rows.find((x) => x.is_live)?.slug ?? "";
}

export const getCityCatalog = () => catalog;
export const getActiveCities = () => catalog.filter((c) => c.is_live);
export const getCity = (slug: string) => catalog.find((c) => c.slug === slug);
export const cityLabel = (slug: string | null | undefined) => slug ? (getCity(slug)?.name ?? CONFIG.cities[slug]?.name ?? slug) : "";
