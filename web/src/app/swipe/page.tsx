import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import SwipePage from "@/components/pages/SwipePage";

export const metadata: Metadata = pageMeta({ title: "Discover plans", description: "Swipe through upcoming meetups. Right for interested, left to skip.", path: "/swipe/" });

export default function Page() { return <SwipePage />; }
