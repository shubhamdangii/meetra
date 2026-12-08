import type { Metadata } from "next";
import { Suspense } from "react";
import OnlineGames from "@/components/OnlineGames";
export const metadata: Metadata = { title: "Online game rooms", robots: { index: false } };
export default function Play() {
  return <Suspense><OnlineGames /></Suspense>;
}
