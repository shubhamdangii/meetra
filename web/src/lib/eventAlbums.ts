/** Event-specific photos supplied by the Minglos team. Series templates never use these as covers. */
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const albumPhotos: Record<string, string[]> = {
  "x1022-bhilwara-20261206": Array.from({ length: 8 }, (_, i) => `${base}/images/recaps/gouransh-live-bhilwara/${i + 1}.webp`),
};

export const eventAlbumPhotos = (planRef: string) => albumPhotos[planRef] ?? [];
