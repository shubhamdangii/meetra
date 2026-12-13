import type { Metadata } from "next";
import { Suspense } from "react";
import EventPage from "@/components/pages/EventPage";

export const metadata: Metadata = { title: "Meetup", robots: { index: false, follow: true }, description: "A small hosted meetup for people coming solo: see the date, area, price and host, and request a seat on minglos." };

export default function Page() {
  return <Suspense fallback={<div className="wrap route-loading" role="status">Loading meetup details…</div>}><EventPage /></Suspense>;
}
