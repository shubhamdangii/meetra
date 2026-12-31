"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { groupCityDates, type CityDate } from "@/lib/city-seo";
import styles from "@/app/meetups/[city]/listing.module.css";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const excerpt = (s: string) => s.length <= 170 ? s : s.slice(0, 170).replace(/\s+\S*$/, "") + "…";
export function CityEventList({ events, generatedAt }: { events: CityDate[]; generatedAt: number }) {
  const [now, setNow] = useState(generatedAt);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const groups = groupCityDates(events, now);
  return groups.length ? <ul className={`${styles.events} ${styles.dateCards}`}>{groups.map(dates => {
    const event = dates[0];
    return <li key={event.id}>
      <h3>{event.name}</h3>
      <p className={styles.meta}>{event.area} · {event.price === 0 ? "Free booking" : `${event.estimated ? "Est. " : ""}₹${event.price.toLocaleString("en-IN")}`}</p>
      <p>{excerpt(event.about)}</p>
      <ul className={styles.dates} aria-label={`Dates for ${event.name}`}>{dates.map(date => <li key={date.id}>
        <Link href={date.path} aria-label={`${date.name}, ${date.dateLabel}, ${time.format(new Date(date.start))} IST`}>
          {Date.parse(date.start) <= now ? "Happening now · " : ""}{date.dateLabel} · {time.format(new Date(date.start))}
        </Link>
      </li>)}</ul>
    </li>;
  })}</ul> : <div className={styles.empty}><h3>No current dates in this collection</h3><p>New dates may be available in the live catalogue.</p><Link href="/events/">Explore meetups →</Link></div>;
}
