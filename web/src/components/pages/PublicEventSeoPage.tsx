import Link from "next/link";
import { CONFIG } from "@/lib/config";
import { responsiveImage } from "@/lib/responsive-images";
import { Suspense } from "react";
import EventPage from "@/components/pages/EventPage";
import { publicEventSchema, type PublicEventSeo } from "@/lib/event-seo.server";
import { breadcrumbs, jsonLd, webPage } from "@/lib/seo";

export function PublicEventSeoPage({ event }: { event: PublicEventSeo }) {
  const eventSchema = publicEventSchema(event);
  const summary = <section className="wrap page-hero">
    <h1>{event.name}</h1>
    <p>{event.detail}</p>
    {!event.image.endsWith("/og.png") && <div className="ev-hero" style={{maxWidth: 680}}><div className="poster"><img className="photo" src={event.image} {...responsiveImage(event.image.startsWith(CONFIG.siteUrl + "/images/") ? event.image.slice(CONFIG.siteUrl.length) : event.image, "(max-width: 600px) 94vw, 680px")} alt={`Cover for ${event.name}`} loading="eager" fetchPriority="high" decoding="async" /></div></div>}
    <p>{event.about}</p>
    {event.publicVenue && <p>{event.publicVenue.venue_name} · {event.publicVenue.street_address}, {event.publicVenue.locality}, {event.publicVenue.region} {event.publicVenue.postal_code}</p>}
  <p><Link href={`/meetups/${event.citySlug}/`}>More meetups in {event.city}</Link> · <Link href="/guides/first-solo-meetup/">First meetup guide</Link></p>
  </section>;
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetups", path: "/events/" }, { name: event.city, path: `/meetups/${event.citySlug}/` }, { name: event.name, path: event.path }])) }} />
    {eventSchema ? <script id="public-event-schema" type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(eventSchema) }} /> : <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...webPage({ name: event.name, description: event.description, path: event.path }), ...(!event.image.endsWith("/og.png") ? { primaryImageOfPage: { "@type": "ImageObject", contentUrl: event.image } } : {}) }) }} />}
    <Suspense fallback={summary}><EventPage eventId={event.id} initialSummary={summary} publicVenue={event.publicVenue} /></Suspense>
  </>;
}
