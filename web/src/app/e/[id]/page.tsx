import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventPage from "@/components/pages/EventPage";
import { getPublicEventSeo, publicEventMetadata, publicEventSchema } from "@/lib/event-seo.server";
import { breadcrumbs, jsonLd, webPage } from "@/lib/seo";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;

export async function generateStaticParams() {
  const events = await getPublicEventSeo();
  // Next's static exporter needs a params entry even in local builds with no production data.
  const paths = new Set(events.flatMap(event => [event.segment, event.legacySegment, event.id]));
  return paths.size ? [...paths].map(id => ({ id })) : [{ id: "_empty" }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const event = (await getPublicEventSeo()).find(row => row.segment === id || row.legacySegment === id || row.id === id);
  return event ? publicEventMetadata(event) : { title: "Meetup unavailable", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const event = (await getPublicEventSeo()).find(row => row.segment === id || row.legacySegment === id || row.id === id);
  if (!event) notFound();
  const eventSchema = publicEventSchema(event);
  const summary = <section className="wrap page-hero">
    <h1>{event.name}</h1>
    <p>{event.detail}</p>
    <p>{event.about}</p>
    {event.publicVenue && <p>{event.publicVenue.venue_name} · {event.publicVenue.street_address}, {event.publicVenue.locality}, {event.publicVenue.region} {event.publicVenue.postal_code}</p>}
  </section>;
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetups", path: "/events/" }, { name: event.name, path: event.path }])) }} />
    {eventSchema ? <script id="public-event-schema" type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(eventSchema) }} /> : <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webPage({ name: event.name, description: event.description, path: event.path })) }} />}
    <Suspense fallback={summary}><EventPage eventId={event.id} initialSummary={summary} publicVenue={event.publicVenue} /></Suspense>
  </>;
}
