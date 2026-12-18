import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import SavedPage from "@/components/pages/SavedPage";

export const metadata: Metadata = { ...pageMeta({ title: "Your Plans & Passes", description: "View your saved meetups, seat requests and confirmed passes on Minglos.", path: "/saved/", image: brandPreviewPath("saved") }), robots: { index: false, follow: false } };

export default function Page() { return <SavedPage />; }
