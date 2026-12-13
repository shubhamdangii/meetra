import { eventAlbumPhotos } from "./eventAlbums";

export function isPastEventPhoto(url?: string | null): url is string {
  return !!url && !/\/images\/(?:template-covers|event-posters|illustrated-covers|gift-sports|city-experiences|run-club|landing|games)\/|\/(?:[^/?#]+-)?cover\.[^/?#]+(?:[?#]|$)/i.test(url);
}

/** Callers supply photos from the event's own diary, never its listing or a series gallery. */
export function pastEventPhoto(planRef: string, diaryPhoto?: string | null): string | null {
  return isPastEventPhoto(diaryPhoto) ? diaryPhoto : eventAlbumPhotos(planRef).find(isPastEventPhoto) ?? null;
}
