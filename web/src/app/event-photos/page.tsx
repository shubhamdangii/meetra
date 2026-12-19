import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import EventPhotosPage from "@/components/pages/EventPhotosPage";
export const metadata: Metadata = { ...pageMeta({ title: "Meetup memories", description: "Open your private event photos securely.", path: "/event-photos/", image: brandPreviewPath("event-photos") }), robots: { index: false, follow: false } };
export default function Page() { return <Suspense fallback={<p className="wrap">Loading event photos…</p>}><EventPhotosPage /></Suspense>; }
