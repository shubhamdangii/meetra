/** Stable daily shuffle: random-looking but never reorders during a render or click.
 * Only real eligible local events are supplied; fillers are editorial examples, not bookings.
 */
export type HeroCard<T, U> = {kind: "event"; item: T} | {kind: "soon"; item: U};

function seededShuffle<T>(input: readonly T[], seed: string): T[] {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  const out = [...input];
  for (let i = out.length - 1; i > 0; i--) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    const j = (state >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function selectHeroCards<T, U>(
  events: readonly T[], previews: readonly U[], seed: string,
  eventKey: (item: T) => string, previewKey: (item: U) => string,
  eventType: (item: T) => string | null | undefined,
): HeroCard<T, U>[] {
  const distinct = <V,>(items: V[], key: (item: V) => string): V[] => {
    const seen = new Set<string>();
    return items.filter(item => { const k = key(item); if (seen.has(k)) return false; seen.add(k); return true; });
  };
  const live = distinct(seededShuffle(events, seed + ":live"), eventKey).slice(0, 4);
  const usedTypes = new Set(live.map(eventType));
  const pool = distinct(seededShuffle(previews, seed + ":soon"), previewKey);
  const ordered = [...pool.filter(p => !usedTypes.has(previewKey(p))), ...pool.filter(p => usedTypes.has(previewKey(p)))];
  return [
    ...live.map(item => ({kind: "event" as const, item})),
    ...ordered.slice(0, 4 - live.length).map(item => ({kind: "soon" as const, item})),
  ];
}
