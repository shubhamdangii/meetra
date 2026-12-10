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
