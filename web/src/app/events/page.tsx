import type { Metadata } from "next";
import Link from "next/link";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { sectionMetadata } from "@/lib/content-seo.server";
import { Suspense } from "react";
import EventsPage from "@/components/pages/EventsPage";

export const metadata: Metadata = sectionMetadata("explore");

export default async function Page() {
  const cities = await getPublicMeetupCities();
  return <>
    <Suspense fallback={<div className="wrap route-loading" role="status"><h1 className="visually-hidden">Explore meetups</h1>Loading plans…</div>}><EventsPage /></Suspense>
    {cities.length > 0 && <nav className="wrap" aria-label="Meetups by city">
      <p>Meetups by city: {cities.map(({ slug, name }, index) =>
        <span key={slug}>{index > 0 && " · "}<Link href={`/meetups/${slug}/`}>{name}</Link></span>)}</p>
    </nav>}
    <nav className="wrap" aria-label="Plan your next meetup" style={{paddingBlock: 12}}><p><Link href="/guides/speed-friending/">Meet new people</Link> · <Link href="/guides/date-night-ideas/">Date night ideas</Link> · <Link href="/guides/christmas-new-year-meetup-ideas/">Festive meetup ideas</Link> · <Link href="/host/">Host your own meetup</Link></p></nav>
  </>;
}
