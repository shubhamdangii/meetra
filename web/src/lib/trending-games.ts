import { DECKS, PARTY } from "./games";

export const DEFAULT_TRENDING_GAME = "secret-santa";
export const TRENDING_GAMES = [
  ...DECKS.map(g => ({ id: g.id, name: g.name, description: g.blurb, icon: g.emoji })),
  ...PARTY.map(g => ({ id: g.id, name: g.name, description: g.line, icon: g.icon })),
];
export const trendingGame = (id: unknown) => TRENDING_GAMES.find(g => g.id === id);
export const trendingCover = (id: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/games/${id}.webp`;
export type TrendingMode = "manual" | "automatic";
export type TrendingRank = { game_id: string; play_count: number };
export type TrendingSettings = { mode: TrendingMode; manual_game: string; effective_game: string; revision: number; updated_at: string; rankings: TrendingRank[] };
export function automaticTrendingGame(ranks: TrendingRank[]) {
  const sorted = ranks.filter(r => trendingGame(r.game_id) && Number.isFinite(Number(r.play_count)) && Number(r.play_count)>0)
    .sort((a,b) => Number(b.play_count)-Number(a.play_count) || a.game_id.localeCompare(b.game_id));
  return sorted[0]?.game_id ?? DEFAULT_TRENDING_GAME;
}
