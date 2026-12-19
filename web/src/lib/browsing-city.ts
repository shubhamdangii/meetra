// Explicit browsing city is independent of the member's profile/home city.
export const BROWSING_CITY_KEY = "mt-browsing-city";
type CityChoice = { slug: string; is_live: boolean };
export function isLiveBrowsingCity(cities: readonly CityChoice[], slug: unknown): slug is string {
  return typeof slug === "string" && !!slug && cities.some(c => c.slug === slug && c.is_live);
}
export function resolveBrowsingCity(cities: readonly CityChoice[], manual: unknown, profile: unknown, browser: unknown): string {
  if (isLiveBrowsingCity(cities, manual)) return manual;
  if (isLiveBrowsingCity(cities, profile)) return profile;
  if (isLiveBrowsingCity(cities, browser)) return browser;
  return cities.find(c => c.is_live)?.slug ?? "";
}
export function mayAutoLocate(cities: readonly CityChoice[], manual: unknown): boolean {
  return !isLiveBrowsingCity(cities, manual);
}

// Manual choices must be committed synchronously before the full homepage navigation.
export function chooseBrowsingCity(cities: readonly CityChoice[], slug: unknown, remember: (city: string) => void, goHome: () => void): boolean {
  if (!isLiveBrowsingCity(cities, slug)) return false;
  remember(slug);
  goHome();
  return true;
}

/** Discovery and public event links must match the selected browsing city, never "all". */
export function matchesBrowsingCity(selected: string, eventCity: string): boolean {
  return !!selected && selected !== "all" && selected === eventCity;
}
