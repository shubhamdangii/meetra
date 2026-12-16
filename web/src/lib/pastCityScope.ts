/** The landing archive only promotes cities currently enabled by the city catalogue. */
export function pastCityScope<T extends { slug: string; is_live: boolean }>(cities: readonly T[], pickedCity: string) {
  const activeCities = cities.filter(city => city.is_live);
  const selected = activeCities.find(city => city.slug === pickedCity)?.slug ?? activeCities[0]?.slug;
  return { activeCities, selected };
}

/** Cross-city archive highlights may only come from active cities. */
export function activePastRows<T extends { city_slug: string }>(rows: readonly T[], activeCities: readonly { slug: string }[]): T[] {
  const slugs = new Set(activeCities.map(city => city.slug));
  return rows.filter(row => slugs.has(row.city_slug));
}
