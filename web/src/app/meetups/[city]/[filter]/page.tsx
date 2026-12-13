import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { cityBrowseGroups } from "@/lib/city-seo";
import { breadcrumbs, itemList, jsonLd, pageMeta } from "@/lib/seo";
import styles from "../listing.module.css";

type Props = { params: Promise<{ city: string; filter: string }> };
export const dynamicParams = false;
export async function generateStaticParams() {
  const cities = await getPublicMeetupCities();
  const entries = cities.flatMap(city => cityBrowseGroups(city.events).map(group => ({ city: city.slug, filter: group.slug })));
  return entries.length ? entries : [{ city: "_empty", filter: "_empty" }];
}
async function listingFor(params: Props["params"]) {
  const { city, filter } = await params;
  const listing = (await getPublicMeetupCities()).find(row => row.slug === city);
  if (!listing) return null;
  const group = cityBrowseGroups(listing.events).find(row => row.slug === filter);
  if (!group) return null;
  const path = `/meetups/${listing.slug}/${group.slug}/`;
  const title = filter === "weekend" ? `Events in ${listing.name} this weekend` : `${group.label} in ${listing.name}`;
  return { listing, group, path, title };
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await listingFor(params);
  if (!data) return { title: "Meetups unavailable", robots: { index: false } };
  return pageMeta({ title: data.title, description: `Discover ${data.group.events.length} upcoming ${data.group.label.toLowerCase()} events in ${data.listing.name}. Check dates, public areas, prices and how to join Minglos.`, path: data.path });
}
export default async function Page({ params }: Props) {
  const data = await listingFor(params);
  if (!data) notFound();
  const { listing, group, path, title } = data;
  return <section className={`wrap page-hero ${styles.listing}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetups", path: "/events/" }, { name: listing.name, path: `/meetups/${listing.slug}/` }, { name: group.label, path }])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemList(path, group.events)) }} />
    <h1>{title}</h1><p>Choose a local Minglos experience. Check event details for availability, booking requirements and any additional costs.</p>
    <ul className={styles.events}>{group.events.map(event => <li key={event.id}><h2><Link href={event.path}>{event.name} · {event.dateLabel}</Link></h2><p>{event.detail}</p><p>{event.about}</p></li>)}</ul>
    <p><Link href={`/meetups/${listing.slug}/`}>All meetups in {listing.name}</Link> · <Link href="/events/">Explore all cities</Link></p>
  </section>;
}
