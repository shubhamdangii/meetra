import { EXTRA_GAMES } from "./extra-games";

export function hasLandscapeGameCover(id: string) {
  return EXTRA_GAMES.some(game => game.id === id);
}

export function gameThumbnail(id: string, width: 144 | 360 | 540) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const revision = hasLandscapeGameCover(id) ? "?v=2" : "?v=4";
  return `${base}/images/games/thumbnails/${id}-${width}.webp${revision}`;
}
