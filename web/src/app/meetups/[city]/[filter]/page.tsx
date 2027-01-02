import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { cityPageGroups, cityWeekendGroup } from "@/lib/city-seo";
import { citySeoTopics, localTopicIdea, localTopicPlanning } from "@/lib/city-topics";
import { breadcrumbs, itemList, jsonLd, pageMeta, webPage } from "@/lib/seo";
import styles from "../listing.module.css";
import { shareImagePath } from "@/lib/public-pages";
import { CityScope } from "@/components/CityScope";
import { CityEventList } from "@/components/pages/CityEventList";
import { topicSearchCopy, topicGuideSlugs } from "@/lib/city-search-copy";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";

type Props = { params: Promise<{ city: string; filter: string }> };
export const dynamicParams = false;
export async function generateStaticParams() {
  const cities = await getPublicMeetupCities();
  const entries = cities.flatMap(city => [...new Set(["weekend", ...cityPageGroups(city.events, city.slug).map(group => group.slug)])].map(filter => ({ city: city.slug, filter })));
  return entries.length ? entries : [{ city: "_empty", filter: "_empty" }];
}
async function listingFor(params: Props["params"]) {
  const { city, filter } = await params;
  const listing = (await getPublicMeetupCities()).find(row => row.slug === city);
  if (!listing) return null;
  const group = filter === "weekend" ? cityWeekendGroup(listing.events) : cityPageGroups(listing.events, listing.slug).find(row => row.slug === filter);
  if (!group) return null;
  const path = `/meetups/${listing.slug}/${group.slug}/`;
  const topic = citySeoTopics(city).find(row => row.slug === filter);
  const title = topic ? `${topic.title} in ${listing.name}` : filter === "weekend" ? `Events in ${listing.name} this weekend` : `${group.label} in ${listing.name}`;
  return { listing, group, path, title, topic };
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await listingFor(params);
  if (!data) return { title: "Meetups unavailable", robots: { index: false } };
  const weekend = data.group.slug === "weekend";
  const description = weekend ? (data.group.events.length ? `Find this weekend's published meetups in ${data.listing.name}. Check dates, activities, fees and availability before requesting a seat.` : `No Minglos meetup dates are currently published for this weekend in ${data.listing.name}. Browse future plans and local ideas.`) : data.topic ? `${data.topic.description} In ${data.listing.name}.` : `Discover ${data.group.events.length} upcoming ${data.group.label.toLowerCase()} events in ${data.listing.name}. Check dates, public areas, prices and how to join Minglos.`;
  const copy = data.topic ? topicSearchCopy(data.topic.slug, data.listing.name, data.group.events.length > 0) : null;
  const metadata = pageMeta({ title: copy?.title ?? data.title, description: copy?.description ?? description, path: data.path, image: shareImagePath(`city-${data.listing.slug}-${data.group.slug}`) });
  return weekend && !data.group.events.length ? {...metadata, robots: {index:false,follow:process.env.NEXT_PUBLIC_APP_ENV !== "staging"}} : metadata;
}
export default async function Page({ params }: Props) {
  const data = await listingFor(params);
  if (!data) notFound();
  const { listing, group, path, title, topic } = data;
  const local = topic && localTopicPlanning(listing.slug, topic.slug);
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetups", path: "/events/" }, { name: listing.name, path: `/meetups/${listing.slug}/` }, { name: group.label, path }])) }} />
    {group.events.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemList(path, group.events)) }} />}
    {topic && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webPage({ name: title, description: topic.description, path })) }} />}
    <CityScope targetCity={listing.slug}><section className={`wrap page-hero ${styles.listing}`} data-ui-polish="city-listing">
    <h1>{title}</h1><p>{group.slug === "weekend" && !group.events.length ? "No meetup dates are published for this weekend yet. Browse future dates or suggest an idea for your city." : topic?.intro ?? "Choose a local Minglos experience. Check event details for availability, booking requirements and any additional costs."}</p>
    <h2>{topic ? "Upcoming matching meetups" : "Available dates"}</h2><CityEventList events={group.events} generatedAt={Date.now()} />
    {group.slug === "weekend" && <p><Link href="/guides/find-local-events/">How to find weekend plans</Link> · <Link href="/swipe/">Vote for future meetup ideas</Link></p>}
    {topic && <>
      <h2>Meetup ideas in {listing.name}</h2>
      <p>These are possible formats, not scheduled events.</p>
      <ul className={styles.events}>{[...topic.ideas, localTopicIdea(listing.slug, topic.slug)].filter((idea): idea is string => typeof idea === "string").map(idea => <li key={idea}>{idea}</li>)}</ul>
      <p><Link href="/swipe/">Suggest or vote for meetup ideas</Link> · <Link href="/host/">Apply to host a meetup</Link></p>
      {local && <section aria-label="Local planning advice"><h2>Planning your meetup in {listing.name}</h2><p>{local[0]}</p><h3>{local[1]}</h3><p>{local[2]}</p></section>}
      <h2>{topic.question}</h2><p>{topic.answer}</p>
      <p>{SEARCH_GUIDES.filter(guide => topicGuideSlugs(topic.slug).includes(guide.slug)).map(guide => <span key={guide.slug}><Link href={guidePath(guide.slug)}>{guide.title}</Link> · </span>)}<Link href="/guides/booking-prices-and-cancellations/">Booking and prices</Link> · <Link href="/safety/">Help &amp; safety</Link></p>
      <nav aria-label="More meetup topics"><h2>Explore more in {listing.name}</h2><ul>{citySeoTopics(listing.slug).filter(item => item.slug !== topic.slug).map(item => <li key={item.slug}><Link href={`/meetups/${listing.slug}/${item.slug}/`}>{item.label}</Link></li>)}</ul></nav>
    </>}
    <p><Link href={`/meetups/${listing.slug}/`}>All meetups in {listing.name}</Link> · <Link href="/events/">Explore all cities</Link></p>
    </section></CityScope></>;
}
