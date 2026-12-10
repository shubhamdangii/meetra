/** Choose up to four real archived meetups: local first, then other cities.
 * Prefer distinct titles and photo URLs; never manufacture dated events. */
export function selectPastHighlights<T extends { plan_ref: string; title: string; city_slug: string; cover: string }>(rows: readonly T[], city: string, limit = 4): T[] {
  const local = rows.filter(row => row.city_slug === city);
  const other = rows.filter(row => row.city_slug !== city);
  const selected: T[] = [];
  const refs = new Set<string>(), titles = new Set<string>(), covers = new Set<string>();
  const append = (pool: readonly T[], distinct: boolean) => {
    for (const row of pool) {
      if (selected.length >= limit) break;
      if (!row.cover || refs.has(row.plan_ref)) continue;
      const title = row.title.trim().toLowerCase();
      if (distinct && (titles.has(title) || covers.has(row.cover))) continue;
      selected.push(row); refs.add(row.plan_ref); titles.add(title); covers.add(row.cover);
    }
  };
  append(local, true);
  append(other, true);
  append(local, false);
  append(other, false);
  return selected;
}
