import Link from "next/link";
import { notFound } from "next/navigation";
import { brandPreviewPath } from "@/lib/brand-share";
import { pageMeta, breadcrumbs, jsonLd, webPage } from "@/lib/seo";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import { cityWeekendGroup } from "@/lib/city-seo";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import styles from "../guides.module.css";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return SEARCH_GUIDES.map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const guide = SEARCH_GUIDES.find(g => g.slug === slug);
  if (!guide) return { title: "Guide unavailable", robots: { index: false } };
  return pageMeta({ title: guide.title, description: guide.description, path: guidePath(guide.slug), image: brandPreviewPath("guide"), alt: guide.title });
}
export default async function Page({ params }: Props) {
  const { slug } = await params;
  const guide = SEARCH_GUIDES.find(g => g.slug === slug);
  if (!guide) notFound();
  const cities = await getPublicMeetupCities();
  const path = guidePath(slug);
  const localTopics = slug === "first-solo-meetup" ? [{ slug: "solo", label: "Solo activities" }, { slug: "strangers", label: "Strangers meetups" }] : (slug === "find-local-events" || slug === "make-new-friends" || slug === "board-game-meetups") ? [{ slug: "make-friends", label: "Make new friends" }, { slug: "couples", label: "Couples activities" }, { slug: "blind-date", label: "Singles meetups" }] : slug === "speed-friending" ? [{ slug: "strangers", label: "Strangers meetups" }, { slug: "make-friends", label: "Make new friends" }] : slug === "date-night-ideas" ? [{ slug: "couples", label: "Couples activities" }, { slug: "blind-date", label: "Singles meetups" }] : [];
  return <article className={`wrap page-hero ${styles.guide}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetup guides", path: "/guides/" }, { name: guide.title, path }])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webPage({ name: guide.title, description: guide.description, path })) }} />
    <nav className="mg-breadcrumb" aria-label="Breadcrumb"><Link href="/guides/">Meetup guides</Link><span aria-hidden="true"> / </span><span aria-current="page">{guide.title}</span></nav>
    <h1>{guide.title}</h1><p>{guide.description}</p>
    {guide.sections.map(({ question, answer }) => <section className={styles.answer} key={question}><h2>{question}</h2><p>{answer}</p></section>)}
    {cities.length > 0 && <section className={styles.answer}><h2>Find upcoming meetups by city</h2><ul className={styles.cityLinks}>{cities.map(city => <li key={city.slug}><Link href={`/meetups/${city.slug}/`}>{city.name} · {city.events.length} upcoming</Link></li>)}</ul></section>}
    {slug === "find-local-events" && cities.some(city => cityWeekendGroup(city.events).events.length > 0) && <section className={styles.answer}><h2>Published meetup dates this weekend</h2><ul className={styles.cityLinks}>{cities.filter(city => cityWeekendGroup(city.events).events.length > 0).map(city => <li key={city.slug}><Link href={`/meetups/${city.slug}/weekend/`}>{city.name} · this weekend</Link></li>)}</ul></section>}
    {cities.length > 0 && localTopics.length > 0 && <section className={styles.answer}><h2>Find the right meetup format in your city</h2><ul className={styles.cityLinks}>{cities.map(city => <li key={city.slug}><strong>{city.name}</strong>{" · "}{localTopics.map((topic, index) => <span key={topic.slug}>{index > 0 && " · "}<Link href={`/meetups/${city.slug}/${topic.slug}/`}>{topic.label}</Link></span>)}</li>)}</ul></section>}
    {slug === "host-a-meetup" ? <p><Link className="btn btn-sun" href="/host/">Apply to host a meetup →</Link> · <Link href="/partners/">Venue partnerships</Link></p> : <Link className="btn btn-sun" href="/events/">Explore upcoming meetups →</Link>}
    {slug === "christmas-new-year-meetup-ideas" && <p><Link href="/santa/">Start a Secret Santa draw</Link> · <Link href="/games/">Play party games with friends</Link> · <Link href="/host/">Apply to host a festive meetup</Link> · <Link href="/swipe/">Suggest an idea</Link></p>}
    {(slug === "board-game-meetups" || slug === "free-and-affordable-meetups") && <p><Link href="/games/">Browse free games and practice with friends</Link></p>}
    <section className={styles.answer}><h2>Related meetup guides</h2><ul className={styles.cityLinks}>{SEARCH_GUIDES.filter(g => g.slug !== slug).map(g => <li key={g.slug}><Link href={guidePath(g.slug)}>{g.title}</Link></li>)}</ul></section>
    <p><Link href="/about/">How it works</Link> · <Link href="/safety/">Help &amp; safety</Link> · <Link href="/guides/">More meetup guides</Link></p>
  </article>;
}

