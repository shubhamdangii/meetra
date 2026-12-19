import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import OnlineGames from "@/components/OnlineGames";
export const metadata: Metadata = { ...pageMeta({ title: "Play with friends", description: "Join online game rooms and play together on Minglos.", path: "/play/", image: brandPreviewPath("play") }), robots: { index: false, follow: false } };
export default function Play() {
  return <Suspense><OnlineGames /></Suspense>;
}
