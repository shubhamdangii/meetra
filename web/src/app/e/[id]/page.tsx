import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventPage from "@/components/pages/EventPage";
import { getPublicEventSeo, publicEventMetadata, publicEventSchema } from "@/lib/event-seo.server";
import { breadcrumbs, jsonLd } from "@/lib/seo";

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
  const summary = <section className="wrap page-hero">
    <h1>{event.name}</h1>
    <p>{event.detail}</p>
    <p>{event.about}</p>
  </section>;
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetups", path: "/events/" }, { name: event.name, path: event.path }])) }} />
    {event.verified && !event.ended && <script id="public-event-schema" type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(publicEventSchema(event)) }} />}
    <Suspense fallback={summary}><EventPage eventId={event.id} initialSummary={summary} /></Suspense>
  </>;
}
