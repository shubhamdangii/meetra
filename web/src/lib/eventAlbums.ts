/** Event-specific photos supplied by the Minglos team. Series templates never use these as covers. */
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const GOURANSH_LIVE_PLAN_REF = "x1022-bhilwara-20261206";
const albumPhotos: Record<string, string[]> = {
  [GOURANSH_LIVE_PLAN_REF]: Array.from({ length: 8 }, (_, i) => `${base}/images/recaps/gouransh-live-bhilwara/${i + 1}.webp`),
};

export const eventAlbumPhotos = (planRef: string) => albumPhotos[planRef] ?? [];

/** Photos from earlier Bhilwara meetups without a recorded event ID. */
export const bhilwaraMeetupPhotos = Array.from({ length: 7 }, (_, i) => `${base}/images/recaps/shaam-mastani-past/${i + 1}.webp`);

/** Artwork and earlier meetup photos shown on the event page. */
export function eventPageMedia(planRef: string) {
  if (planRef !== "x1125-bhilwara-20261213") return null;
  return {
    poster: `${base}/images/event-posters/yeh-shaam-mastani.webp`,
    pastPhotos: bhilwaraMeetupPhotos,
    pastLabel: "Past meetup photos · Bhilwara",
  };
}
