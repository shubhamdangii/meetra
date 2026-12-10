// Stable IDs: never renumber these; a host's saved selection references this list.
export const HOST_COVERS = [
  { id: 1, label: "Chai & conversations", photo: "Boards & Chai" },
  { id: 2, label: "Creative studio", photo: "Pottery & Chai" },
  { id: 3, label: "Bookish afternoons", photo: "Book Swap" },
  { id: 4, label: "Sweet moments", photo: "Cake Painting" },
  { id: 5, label: "Coffee culture", photo: "Coffee Rave" },
  { id: 6, label: "Outdoor adventures", photo: "Cycling Club" },
  { id: 7, label: "Bonfire evenings", photo: "Bonfire Jam" },
  { id: 8, label: "Acoustic nights", photo: "Acoustic Jam" },
  { id: 9, label: "City explorations", photo: "Heritage Walk" },
  { id: 10, label: "Picnic days", photo: "Potluck Picnic" },
] as const;

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export function hostCoverUrl(id: number | null | undefined) {
  const preset = HOST_COVERS.find(c => c.id === id);
  return preset ? `${base}/images/events/${encodeURIComponent(preset.photo)}/cover.webp` : null;
}
export function resolveHostCover(id: number | null | undefined, gallery?: string[] | null) {
  return hostCoverUrl(id) ?? (gallery?.[0] || hostCoverUrl(1)!);
}
