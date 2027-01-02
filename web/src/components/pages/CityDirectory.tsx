"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "../AppProvider";
import styles from "@/app/meetups/[city]/listing.module.css";

type DirectoryCity = { slug: string; name: string };

export default function CityDirectory({ initialCities }: { initialCities: DirectoryCity[] }) {
  const { ready, cities, cityResolved, catalogError, reloadCities, cityEventSummary, setCity } = useApp();
  const router = useRouter();
  const activeCities = cities.filter(city => city.is_live);
  const staticPaths = new Set(initialCities.map(city => city.slug));
  const visible = cityResolved ? activeCities : initialCities;
  const sorted = [...visible].sort((a, b) => a.name.localeCompare(b.name));
  const pick = (slug: string) => setCity(slug, { stayOnPage: true });

  return <section className={`wrap page-hero ${styles.cityIndex}`} data-ui-polish="city-directory">
    <h1>Meetups by city</h1>
    <p>Choose a city to explore its local Minglos meetups.</p>
    <div className={styles.cityGrid}>
      {sorted.map(city => {
        const summary = cityEventSummary(city.slug);
        const label = <><strong>{city.name}</strong>{summary && <small>{summary}</small>}</>;
        return staticPaths.has(city.slug)
          ? <Link className={styles.cityChoice} key={city.slug} href={`/meetups/${city.slug}/`} onClick={() => pick(city.slug)}>{label}</Link>
          : <button className={styles.cityChoice} type="button" key={city.slug} disabled={!ready} onClick={() => { pick(city.slug); router.push("/events/"); }}>{label}</button>;
      })}
    </div>
    {!cityResolved && !sorted.length && <p role="status">Loading cities…</p>}
    {cityResolved && catalogError && !sorted.length && <div role="alert"><p>Locations couldn’t load. Please try again.</p><button className="btn btn-white" type="button" onClick={() => { void reloadCities(); }}>Retry</button></div>}
    {cityResolved && !catalogError && !sorted.length && <p>No active cities are available right now. <Link href="/events/">Explore meetups</Link></p>}
  </section>;
}
