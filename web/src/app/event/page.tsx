import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import EventPage from "@/components/pages/EventPage";

export const metadata: Metadata = { ...pageMeta({ title: "Meetup", description: "Explore a Minglos meetup and check its date, price and seat availability.", path: "/event/", image: brandPreviewPath("event") }), robots: { index: false, follow: true } };

export default function Page() {
  return <Suspense fallback={<div className="wrap route-loading" role="status">Loading meetup details…</div>}><EventPage /></Suspense>;
}
