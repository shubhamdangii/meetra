import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicEventSeoPage } from "@/components/pages/PublicEventSeoPage";
import { getPublicEventSeo, publicEventMetadata } from "@/lib/event-seo.server";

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
  return <PublicEventSeoPage event={event} />;
}
