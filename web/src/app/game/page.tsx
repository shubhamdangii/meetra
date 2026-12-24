import "@/app/route-styles/game-player.css";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import GamePage from "@/components/pages/GamePage";

export const metadata: Metadata = { ...pageMeta({ title: "Party games", description: "Play a free Minglos party game with friends.", path: "/game/", image: brandPreviewPath("game") }), robots: { index: false, follow: true } };

export default function Page() {
  return <Suspense><GamePage /></Suspense>;
}
