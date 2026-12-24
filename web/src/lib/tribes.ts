export const TRIBES = [
  { id: "introverts", name: "Introverts", icon: "🌿", categories: ["chai","books","art","games"] },
  { id: "night-owls", name: "Night owls", icon: "🌙", categories: ["night","music","comedy"] },
  { id: "fitness", name: "Fitness lovers", icon: "🏃", categories: ["fitness","sports","trips"] },
  { id: "foodies", name: "Foodies", icon: "🍜", categories: ["food","chai"] },
  { id: "board-games", name: "Board game lovers", icon: "🎲", categories: ["games"] },
  { id: "new-city", name: "New in the city", icon: "🗺️", categories: ["outing","networking","volunteer"] },
  { id: "creative", name: "Creative souls", icon: "🎨", categories: ["art","film","music","dance","workshop","books"] },
] as const;
export const SOLO_TAG = "Come Alone Club";

// Older listings can carry the Solo friendly label instead of the Club tag.
// Use both in the archive while keeping upcoming booking eligibility unchanged.
export function isPastSoloEvent(tags: string[]) {
  return isSoloEvent({ tags }) || tags.some(tag => tag.trim().toLowerCase() === "solo friendly");
}
export function isSoloEvent(e: { tags: string[] }) {
  return e.tags.some(t => t.trim().toLowerCase() === SOLO_TAG.toLowerCase());
}
export function validTribes(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === "string" && TRIBES.some(t => t.id === v)))].sort() : [];
}
export function tribeScore(category: string, solo: boolean, selected: string[]): number {
  return TRIBES.filter(t => selected.includes(t.id) && ((t.categories as readonly string[]).includes(category) || (solo && ["introverts","new-city"].includes(t.id)))).length;
}
export const DEMAND_TARGET = 10;

/** Stable ranking only when a member has chosen interests. Never hide other events. */
export function rankForTribes<T extends { cat: string; tags: string[] }>(items: readonly T[], selected: string[]): T[] {
  const prefs = validTribes(selected);
  if (!prefs.length) return [...items];
  return items.map((item, index) => ({item,index,score:tribeScore(item.cat,isSoloEvent(item),prefs)}))
    .sort((a,b) => b.score-a.score || a.index-b.index).map(x=>x.item);
}
