import type { Metadata } from "next";
import { Suspense } from "react";
import GamePage from "@/components/pages/GamePage";

export const metadata: Metadata = { title: "Game", robots: { index: false, follow: true }, description: "A free party game for one phone and a whole table, from the minglos game shelf." };

export default function Page() {
  return <Suspense><GamePage /></Suspense>;
}
