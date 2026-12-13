import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { shareImagePath } from "@/lib/public-pages";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ city: string }> };
export const dynamicParams = false;

export async function generateStaticParams() {
  const cities = await getPublicMeetupCities();
  return cities.length ? cities.map(({ slug }) => ({ city: slug })) : [{ city: "_empty" }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city } = await params;
  const listing = (await getPublicMeetupCities()).find(row => row.slug === city);
  if (!listing) return { title: "Meetups unavailable", robots: { index: false } };
  return pageMeta({
    title: `Upcoming meetups in ${listing.name}`,
    description: `Find upcoming Minglos meetups in ${listing.name}. See dates, local areas and prices for plans you can come to solo.`,
    path: `/meetups/${listing.slug}/`, image: shareImagePath(`city-${listing.slug}`),
  });
}

export default async function Page({ params }: Props) {
  const { city } = await params;
  const cities = await getPublicMeetupCities();
  const listing = cities.find(row => row.slug === city);
  if (!listing) notFound();
  return <section className="wrap page-hero">
    <h1>Upcoming meetups in {listing.name}</h1>
    <p>Find a Minglos meetup you can come to solo.</p>
    <ul>
      {listing.events.map(event => <li key={event.id}>
        <h2><Link href={event.path}>{event.name}</Link></h2>
        <p>{event.detail}</p>
      </li>)}
    </ul>
    <p><Link href="/events/">Explore all meetups</Link></p>
    {cities.length > 1 && <nav aria-label="Other cities"><ul>
      {cities.filter(row => row.slug !== city).map(row => <li key={row.slug}><Link href={`/meetups/${row.slug}/`}>{row.name}</Link></li>)}
    </ul></nav>}
  </section>;
}
