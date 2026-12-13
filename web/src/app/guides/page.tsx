import Link from "next/link";
import { pageMeta, breadcrumbs, itemList, jsonLd } from "@/lib/seo";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import styles from "./guides.module.css";

export const metadata = pageMeta({ title: "Social meetup guides & first-timer answers", description: "Practical answers on meeting new people, finding local events, booking seats and meetup safety.", path: "/guides/" });

export default function Page() {
  return <section className={`wrap page-hero ${styles.guide}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Meetup guides", path: "/guides/" }])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemList("/guides/", SEARCH_GUIDES.map(g => ({ name: g.title, path: guidePath(g.slug) })))) }} />
    <h1>Make the most of your next meetup</h1>
    <p>Find clear answers about coming solo, local events, seat requests and staying comfortable with new people.</p>
    <ul className={styles.guideList}>{SEARCH_GUIDES.map(guide => <li key={guide.slug}><h2><Link href={guidePath(guide.slug)}>{guide.title}</Link></h2><p>{guide.description}</p></li>)}</ul>
    <Link className="btn btn-sun" href="/events/">Find a meetup →</Link>
    <p><Link href="/about/">How Minglos works</Link> · <Link href="/safety/">Help &amp; safety</Link></p>
  </section>;
}
