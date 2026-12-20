"use client";

import { type ReactNode, useEffect, useState } from "react";
import { EXTRA_GAMES } from "@/lib/extra-games";
import { getSupabase } from "@/lib/supabase";
import { DEFAULT_TRENDING_GAME, TRENDING_GAMES, trendingGame, type TrendingRank } from "@/lib/trending-games";
import { HomepageGameCarousel } from "./HomepageGameCarousel";
import { HomepageTrendingPromo } from "./HomepageTrendingPromo";

const homeGames = new Map([...TRENDING_GAMES, ...EXTRA_GAMES].map(game => [game.id, game.name]));
const defaultMoreGames = ["trivia", "dumb-charades", "two-truths"];

export default function HomepageTrendingGames({ defaultPromo }: { defaultPromo: ReactNode }) {
  const [featured, setFeatured] = useState(DEFAULT_TRENDING_GAME);
  const [ranks, setRanks] = useState<TrendingRank[]>([]);
  useEffect(() => {
    let active = true, version = 0;
    const sb = getSupabase();
    if (!sb) return;
    const load = async () => {
      const current = ++version;
      const [picked, counts] = await Promise.allSettled([
        sb.rpc("homepage_trending_game"),
        sb.rpc("game_play_counts"),
      ]);
      if (!active || current !== version) return;
      if (picked.status === "fulfilled" && !picked.value.error && trendingGame(picked.value.data)) {
        setFeatured(picked.value.data as string);
      }
      if (counts.status === "fulfilled" && !counts.value.error && Array.isArray(counts.value.data)) {
        setRanks(counts.value.data as TrendingRank[]);
      }
    };
    void load();
    const timer = window.setInterval(load, 60000);
    const visible = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, []);
  const game = trendingGame(featured)!;
  const rankedPicks = ranks
    .filter(row => Number.isFinite(Number(row.play_count)) && Number(row.play_count) > 0)
    .sort((a, b) => Number(b.play_count) - Number(a.play_count) || a.game_id.localeCompare(b.game_id))
    .map(row => row.game_id);
  const carouselGames = [...new Set([...EXTRA_GAMES.map(game => game.id), ...rankedPicks, ...defaultMoreGames, ...homeGames.keys()])]
    .filter(id => id !== game.id && homeGames.has(id))
    .map(id => ({ id, name: homeGames.get(id)! }));
  carouselGames.push({ id: game.id, name: game.name });
  return <>
    {game.id === DEFAULT_TRENDING_GAME ? defaultPromo : <HomepageTrendingPromo game={game} />}
    <HomepageGameCarousel games={carouselGames} />
  </>;
}
