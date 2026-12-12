import { GIFT_CITY_SLUGS, GIFT_SPORTS } from "./gift-sports";

// Local routes and venue-dependent templates have an explicit city list.
// Portable formats can be proposed in any live city.
const localCities: Record<string, readonly string[]> = {
  "Sunrise Trek": ["jaipur"],
  "Street Food Walk": ["ahmedabad"],
  "Heritage Walk": ["ahmedabad"],
  "Salsa Social": ["jaipur", "ahmedabad"],
  ...Object.fromEntries(GIFT_SPORTS.map(s => [s.eventType, GIFT_CITY_SLUGS])),
};

export function templateIsAvailable(type: string, city: string): boolean {
  return !Object.hasOwn(localCities, type) || localCities[type].includes(city);
}

export function isCityScopedTemplate(type: string): boolean {
  return Object.hasOwn(localCities, type);
}

const cityArtwork: Record<string, string> = {
  "Sunrise Trek": "nahargarh",
  "Street Food Walk": "ahmedabad-street-food",
  "Heritage Walk": "ahmedabad-heritage",
  "Salsa Social": "salsa-social",
};

export function localTemplateCover(type: string | null | undefined, city: string): string | undefined {
  const key = type ? cityArtwork[type] : undefined;
  return key && type && templateIsAvailable(type, city) ? `/images/city-experiences/${key}.webp` : undefined;
}
