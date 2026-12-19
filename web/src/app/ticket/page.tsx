import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import TicketPage from "@/components/pages/TicketPage";

export const metadata: Metadata = { ...pageMeta({ title: "Your door pass", description: "Open your Minglos door pass securely. Booking details are private.", path: "/ticket/", image: brandPreviewPath("ticket") }), robots: { index: false, follow: false } };

export default function Page() {
  return <Suspense><TicketPage /></Suspense>;
}
