import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import GamesPage from "@/components/pages/GamesPage";

export const metadata: Metadata = sectionMetadata("games");

export default function Page() { return <GamesPage />; }
