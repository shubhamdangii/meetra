import type { Metadata } from "next";
import Link from "next/link";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { pageMeta } from "@/lib/seo";
import { Suspense } from "react";
import EventsPage from "@/components/pages/EventsPage";

export const metadata: Metadata = pageMeta({ title: "Explore meetups", description: "Every hosted meetup this month in Ahmedabad, Jaipur and Bhilwara. Filter by day, category and city.", path: "/events/" });

export default async function Page() {
  const cities = await getPublicMeetupCities();
  return <>
    <Suspense fallback={<div className="wrap route-loading" role="status"><h1 className="visually-hidden">Explore meetups</h1>Loading plans…</div>}><EventsPage /></Suspense>
    {cities.length > 0 && <nav className="wrap" aria-label="Meetups by city">
      <p>Meetups by city: {cities.map(({ slug, name }, index) =>
        <span key={slug}>{index > 0 && " · "}<Link href={`/meetups/${slug}/`}>{name}</Link></span>)}</p>
    </nav>}
  </>;
}
