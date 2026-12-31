import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { shareImagePath } from "@/lib/public-pages";
import { breadcrumbs, itemList, jsonLd, pageMeta, webPage } from "@/lib/seo";
import { cityPageGroups, cityDayGroups, CITY_NEIGHBOURHOOD_GUIDE } from "@/lib/city-seo";
import { CITY_WEEKEND_EDITORIAL } from "@/lib/city-weekend-editorial";
import { citySearchCopy } from "@/lib/city-search-copy";
import { getPublicMemories } from "@/lib/content-seo.server";
import styles from "./listing.module.css";
import { CityScope } from "@/components/CityScope";
import { CityEventList } from "@/components/pages/CityEventList";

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
    ...citySearchCopy(listing.name, listing.events.length > 0),
    path: `/meetups/${listing.slug}/`, image: shareImagePath(`city-${listing.slug}`),
  });
}

export default async function Page({ params }: Props) {
  const { city } = await params;
  const [cities, memories] = await Promise.all([getPublicMeetupCities(), getPublicMemories()]);
  const listing = cities.find(row => row.slug === city);
  if (!listing) notFound();
  const groups = cityPageGroups(listing.events, listing.slug);
  const path = `/meetups/${listing.slug}/`;
  const dayGroups = cityDayGroups(listing.events);
  const neighbourhood = CITY_NEIGHBOURHOOD_GUIDE[listing.slug];
  const weekendIdeas = CITY_WEEKEND_EDITORIAL[listing.slug];
  const localMemories = memories.filter(memory => memory.citySlug === listing.slug).slice(-4).reverse();
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetups", path: "/events/" }, { name: listing.name, path }])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webPage({ name: `Upcoming events and social meetups in ${listing.name}`, description: `Browse published Minglos meetup dates and suggested formats in ${listing.name}.`, path })) }} />
    {listing.events.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemList(path, listing.events)) }} />}
    <CityScope targetCity={listing.slug}><section className={`wrap page-hero ${styles.listing}`} data-ui-polish="city-listing">
    <h1>Upcoming events & social meetups in {listing.name}</h1>
    <p>Looking for things to do in {listing.name}? {listing.events.length ? "Choose from real Minglos meetups below, from small group activities to new experiences. Come solo or check the event page for guest options." : "No upcoming dates are listed yet. Explore the meetup formats below, suggest an idea, or apply to host a local experience."}</p>
    {groups.length > 0 && <nav aria-label="Find meetups by interest"><p>Explore local events: {groups.map((group, i) => <span key={group.slug}>{i > 0 && " · "}<Link href={path + group.slug + "/"}>{group.label}</Link></span>)}</p></nav>}
    <h2>Upcoming meetup dates in {listing.name}</h2>
    <CityEventList events={listing.events} generatedAt={Date.now()} />
    <h3>Looking for meetups today or tomorrow?</h3>
    <p>Dates below reflect the published catalogue at its last update. Check the event page before travelling.</p>
    {dayGroups.map(day => <p key={day.label}><strong>{day.label}:</strong>{" "}{day.events.length ? day.events.map((event, i) => <span key={event.id}>{i > 0 && " · "}<Link href={event.path}>{event.name}</Link></span>) : "No dates listed."}</p>)}
    {neighbourhood && <section><h3>Find meetups near your neighbourhood</h3><p>{neighbourhood} These are area references, not confirmed venues.</p></section>}
    <h2>Joining a meetup in {listing.name}</h2>
    <p>Pick an event that matches your interests, check its date, price and public meeting area, then request a seat. Confirmation and any exact venue instructions are available in Your plans when eligible.</p>
    <h3>What can I do in {listing.name} this weekend?</h3>
    <p>{groups.some(g => g.slug === "weekend") ? <>Browse <Link href={path + "weekend/"}>this weekend’s events</Link> for dates, activities and booking details.</> : <>No weekend collection is listed in this catalogue right now. Check the upcoming dates above or <Link href="/events/">Explore</Link> for newer plans.</>}</p>
    {weekendIdeas && <section aria-label="Weekend activity ideas"><h3>{weekendIdeas.heading}</h3><p>Ideas to plan your own weekend, not confirmed Minglos events.</p><ul className={styles.events}><li><strong>Morning:</strong> {weekendIdeas.morning}</li><li><strong>Afternoon:</strong> {weekendIdeas.afternoon}</li><li><strong>Evening:</strong> {weekendIdeas.evening}</li></ul><p>{groups.some(g => g.slug === "weekend") ? <Link href={path + "weekend/"}>Check published weekend dates</Link> : <Link href="/swipe/">Suggest a weekend meetup idea</Link>} · <Link href="/guides/find-local-events/">Weekend planning guide</Link></p></section>}
    <h3>How do I find local meetups near me?</h3>
    <p>Start with the city catalogue and look for a format and date that work for you. Check the public meeting area and booking details before requesting a seat. <Link href="/guides/find-local-events/">See the local meetup planning guide</Link>.</p>
    <h3>Can I come alone?</h3>
    <p>Yes. Minglos is designed for people coming solo. Check the event details for audience restrictions and guest options.</p>
    <h3>Are meetups free?</h3>
    <p>Some events have no booking fee; others have a reservation price or estimated costs. The event page explains the price and any extras. <Link href="/guides/free-and-affordable-meetups/">Find free and affordable meetup ideas</Link>.</p>
    <p><Link href="/guides/christmas-new-year-meetup-ideas/">Christmas &amp; New Year meetup ideas</Link> · <Link href="/guides/host-a-meetup/">First-time host checklist</Link></p>
    <p><Link href="/swipe/">Suggest a meetup idea</Link> · <Link href="/host/">Apply to host</Link></p>
    {(localMemories.length > 0 || listing.slug === "bhilwara") && <section><h2>Past Minglos meetups in {listing.name}</h2><ul>{listing.slug === "bhilwara" && <li><Link href="/past/goransh-live/">Gouransh Is Live — Bhilwara photo diary</Link></li>}{localMemories.map(memory => <li key={memory.id}><Link href={memory.path}>{memory.name}</Link></li>)}</ul></section>}
    <p><Link href="/events/">Explore all meetups</Link> · <Link href="/past/">Past experiences</Link> · <Link href="/safety/">Help &amp; safety</Link> · <Link href="/guides/">Meetup guides</Link></p>
    {cities.length > 1 && <nav aria-label="Other cities"><h2>Meetups in other cities</h2><ul>
      {cities.filter(row => row.slug !== city).map(row => <li key={row.slug}><Link href={`/meetups/${row.slug}/`}>{row.name}</Link></li>)}
    </ul></nav>}
    </section></CityScope></>;
}
