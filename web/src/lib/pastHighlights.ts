/** Keep each city archive local, with photo albums and other past listings both accessible. */
export function selectPastHighlights<T extends { plan_ref: string; city_slug: string; cover: string }>(rows: readonly T[], city: string) {
  const albums: T[] = [];
  const listings: T[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.city_slug !== city || seen.has(row.plan_ref)) continue;
    seen.add(row.plan_ref);
    if (row.cover) albums.push(row);
    else listings.push(row);
  }
  return { albums, listings };
}

/** Unknown venue: omit the observed placeholder instead of inventing a location. */
export function publicArchiveArea(area: string | null | undefined) {
  const cleaned = (area ?? "").trim();
  return cleaned.toLowerCase() === "juygftd" ? "" : cleaned;
}
