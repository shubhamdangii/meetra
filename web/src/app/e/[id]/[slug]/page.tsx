import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicEventSeoPage } from "@/components/pages/PublicEventSeoPage";
import { getPublicEventSeo, publicEventMetadata } from "@/lib/event-seo.server";

// id is the city's slug here. The one-segment route remains exported
// for existing shared links and points to the city-specific canonical.
type Props = { params: Promise<{ id: string; slug: string }> };
export const dynamicParams = false;

export async function generateStaticParams() {
  const events = await getPublicEventSeo();
  return events.length ? events.map(event => ({ id: event.citySlug, slug: event.segment })) : [{ id: "_empty", slug: "_empty" }];
}

async function findEvent(params: Props["params"]) {
  const { id, slug } = await params;
  return (await getPublicEventSeo()).find(event => event.citySlug === id && event.segment === slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await findEvent(params);
  return event ? publicEventMetadata(event) : { title: "Meetup unavailable", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const event = await findEvent(params);
  if (!event) notFound();
  return <PublicEventSeoPage event={event} />;
}
