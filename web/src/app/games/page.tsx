import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import GamesPage from "@/components/pages/GamesPage";

export const metadata: Metadata = pageMeta({ title: "Party games", description: "Card decks and party games for one phone and a whole table.", path: "/games/" });

export default function Page() { return <GamesPage />; }
