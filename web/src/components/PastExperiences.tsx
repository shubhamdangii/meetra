"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cityName, eventUrl, typePhotos } from "@/lib/events";
import { useApp } from "./AppProvider";
import { MemoryImage, useHostedMemories, type DiaryRow } from "./Diary";
import { Lightbox } from "./Photos";
import styles from "./past-experiences.module.css";

const previewSize = 4;
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});

function CityExperiences({ city, rows }: { city: string; rows: DiaryRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const { byId } = useApp();
  const [series, setSeries] = useState<string[]>([]);
  const [openPhoto, setOpenPhoto] = useState<number | null>(null);
  const titles = new Set<string>();
  const preview = rows.filter(row => {
    if (!row.cover || titles.has(row.title)) return false;
    titles.add(row.title);
    return true;
  }).slice(0, previewSize);
  const others = rows.filter(row => !preview.includes(row));
  const ordered = [...preview, ...others];
  const visible = expanded ? ordered : ordered.slice(0, previewSize);
  return <section className={styles.group} aria-label={cityName(city)}>
    <h3>{cityName(city)}</h3>
    {rows.length === 0 ? <p className="muted">No past experiences in this archive yet.</p> : <>
      <div className={styles.grid} id={`recaps-${city}`}>
        {visible.map(row => {
          const hasAlbum = row.photoSource === "album";
          const date = new Date(row.starts_at);
          const content = <>
            {row.cover && <div className={styles.picture}><MemoryImage src={row.cover}
              alt={hasAlbum ? `Photo from ${row.title}` : `Minglos ${row.event_type || row.title} series photo`}
              loading="lazy" decoding="async" /></div>}
            <div className={styles.caption}>
              <time dateTime={row.starts_at}>{dateFormat.format(date)}</time>
              <strong>{row.title}</strong>
              <span>{hasAlbum ? `View album · ${row.photos} photo${row.photos === 1 ? "" : "s"}`
                : row.cover ? "Meetup series photo" : row.area}</span>
            </div>
          </>;
          if (hasAlbum) return <Link key={row.plan_ref} className={styles.card} href={`/past/?diary=${encodeURIComponent(row.plan_ref)}`}>{content}</Link>;
          if (row.cover) return <button type="button" key={row.plan_ref} className={styles.card}
            aria-label={`View meetup series photos for ${row.title}, ${dateFormat.format(date)}`}
            onClick={() => {
              const photos = typePhotos(row.event_type || row.title);
              setSeries([row.cover, ...photos.filter(src => src !== row.cover)]);
              setOpenPhoto(0);
            }}>{content}</button>;
          return byId(row.plan_ref)
            ? <Link key={row.plan_ref} className={styles.card} href={eventUrl(row.plan_ref)}>{content}</Link>
            : <article key={row.plan_ref} className={styles.card}>{content}</article>;
        })}
      </div>
      {rows.length > previewSize && <button type="button" className="btn btn-white"
        aria-expanded={expanded} aria-controls={`recaps-${city}`} onClick={() => setExpanded(!expanded)}>
        {expanded ? "Show fewer" : `Show all ${rows.length} experiences`}
      </button>}
    </>}
    <Lightbox photos={series.map(src => ({ src, caption: "Meetup series photo" }))} index={openPhoto} onIndex={setOpenPhoto} />
  </section>;
}

function CityArchive({ city }: { city: string }) {
  const { rows, loading, error, reload } = useHostedMemories(city, true);
  if (error) return <div role="alert"><p>{error}</p><button type="button" className="btn btn-white" onClick={reload}>Retry</button></div>;
  if (loading) return <p role="status">Loading past experiences…</p>;
  return <CityExperiences city={city} rows={(rows ?? []).filter(row => row.city_slug === city)} />;
}

export default function PastExperiences() {
  const { city } = useApp();
  return <CityGallery key={city} navbarCity={city} />;
}

function CityGallery({ navbarCity }: { navbarCity: string }) {
  const { cities, catalogError, reloadCities } = useApp();
  const [pickedCity, setPickedCity] = useState(navbarCity);
  const selected = cities.some(c => c.slug === pickedCity) ? pickedCity : cities.find(c => c.is_live)?.slug ?? cities[0]?.slug;
  const [nearby, setNearby] = useState(false);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!section.current || !("IntersectionObserver" in window)) { setNearby(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNearby(true); observer.disconnect(); }
    }, { rootMargin: "600px" });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);
  return <section ref={section} className={`wrap sec ${styles.archive}`} aria-labelledby="past-experiences" >
    <h2 id="past-experiences" className="h2">Past <span className="serif">experiences.</span></h2>
    <div className={styles.filters} role="group" aria-label="Filter past experiences by city">
      {cities.map(({slug}) => <button type="button" key={slug}
        aria-pressed={selected === slug} onClick={() => setPickedCity(slug)}>{cityName(slug)}</button>)}
    </div>
    {selected === "bhilwara" && <p><Link className="btn btn-white btn-sm" href="/past/goransh-live/">Goransh Live · Open diary →</Link></p>}
    {selected && nearby ? <CityArchive key={selected} city={selected} />
      : catalogError && !cities.length ? <div role="alert"><p>Cities couldn’t load.</p><button type="button" className="btn btn-white" onClick={() => void reloadCities()}>Retry</button></div>
      : <p role="status">{nearby && !cities.length ? "No city archive available yet." : "Loading past experiences…"}</p>}
  </section>;
}
