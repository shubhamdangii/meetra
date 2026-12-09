import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { Suspense } from "react";
import EventsPage from "@/components/pages/EventsPage";

export const metadata: Metadata = pageMeta({ title: "Explore meetups", description: "Every hosted meetup this month in Ahmedabad, Jaipur and Bhilwara. Filter by day, category and city.", path: "/events/" });

export default function Page() {
  return <Suspense fallback={<div className="wrap route-loading" role="status"><h1 className="visually-hidden">Explore meetups</h1>Loading plans…</div>}><EventsPage /></Suspense>;
}
