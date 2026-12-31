import Link from "next/link";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { pageMeta } from "@/lib/seo";
import styles from "./[city]/listing.module.css";

export const metadata = pageMeta({
  title: "Meetups by city",
  description: "Explore Minglos social meetups, local experiences and upcoming dates in your city.",
  path: "/meetups/",
});

export default async function Page() {
  const cities = await getPublicMeetupCities();
  return <section className={`wrap page-hero ${styles.cityIndex}`} data-ui-polish="city-directory">
    <h1>Other city meetups</h1>
    <p>Choose a city to explore its local Minglos meetups.</p>
    <div className={styles.cityGrid} style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 20 }}>
      {cities.map(city => <Link className="btn btn-white" key={city.slug} href={`/meetups/${city.slug}/`}>{city.name}</Link>)}
    </div>
    {!cities.length && <p>No cities are listed right now. <Link href="/events/">Explore meetups</Link></p>}
  </section>;
}
