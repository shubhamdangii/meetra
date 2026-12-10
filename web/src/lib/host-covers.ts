// Stable IDs: never renumber these; a host's saved selection references this list.
export const HOST_COVERS = [
  { id: 1, label: "Chai & conversations", photo: "boards-and-chai" },
  { id: 2, label: "Creative studio", photo: "pottery-and-chai" },
  { id: 3, label: "Bookish afternoons", photo: "book-swap" },
  { id: 4, label: "Sweet moments", photo: "cake-painting" },
  { id: 5, label: "Coffee culture", photo: "coffee-rave" },
  { id: 6, label: "Outdoor adventures", photo: "cycling-club" },
  { id: 7, label: "Bonfire evenings", photo: "bonfire-jam" },
  { id: 8, label: "Acoustic nights", photo: "acoustic-jam" },
  { id: 9, label: "City explorations", photo: "heritage-walk" },
  { id: 10, label: "Picnic days", photo: "potluck-picnic" },
] as const;

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export function hostCoverUrl(id: number | null | undefined) {
  const preset = HOST_COVERS.find(c => c.id === id);
  return preset ? `${base}/images/template-covers/${preset.photo}/1.webp` : null;
}
export function resolveHostCover(id: number | null | undefined, gallery?: string[] | null) {
  return hostCoverUrl(id) ?? (gallery?.[0] || hostCoverUrl(1)!);
}
