"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cityName, EVENT_TYPES, eventUrl, typePhotos } from "@/lib/events";
import { useApp } from "./AppProvider";
import { MemoryImage, useHostedMemories, type DiaryRow } from "./Diary";
import { Lightbox } from "./Photos";
import styles from "./past-experiences.module.css";

const previewSize = 4;
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});

function CityExperiences({ city, rows, showMorePhotos }: { city: string; rows: DiaryRow[]; showMorePhotos: boolean }) {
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
  const photoCount = visible.filter(row => row.cover).length;
  const otherSeries = showMorePhotos && photoCount < previewSize
    ? EVENT_TYPES.filter(type => typePhotos(type).length && !visible.some(row => row.cover && (row.event_type || row.title) === type)).slice(0, previewSize - photoCount)
    : [];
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
    {otherSeries.length > 0 && <div className={styles.community}>
      <h4>Meetup photos from across Minglos</h4>
      <div className={styles.grid}>{otherSeries.map(type => {
        const photos = typePhotos(type);
        return <button type="button" className={styles.card} key={type} aria-label={`View ${type} series photos`}
          onClick={() => { setSeries(photos); setOpenPhoto(0); }}>
          <div className={styles.picture}><MemoryImage src={photos[0]} alt={`${type} meetup series`} loading="lazy" decoding="async" /></div>
          <div className={styles.caption}><strong>{type}</strong></div>
        </button>;
      })}</div>
    </div>}
    <Lightbox photos={series.map(src => ({ src, caption: "Meetup series photo" }))} index={openPhoto} onIndex={setOpenPhoto} />
  </section>;
}

export default function PastExperiences() {
  const { cities } = useApp();
  const [selected, setSelected] = useState("all");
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
  const { rows, loading, error, reload } = useHostedMemories(nearby ? "all" : undefined, true);
  const groups = new Map<string, DiaryRow[]>();
  for (const row of rows ?? []) {
    const group = groups.get(row.city_slug) ?? [];
    group.push(row);
    groups.set(row.city_slug, group);
  }
  const slugs = Array.from(new Set([...cities.map(c => c.slug), ...groups.keys()]));
  const visible = selected === "all" ? slugs.filter(slug => groups.has(slug)) : [selected];
  return <section ref={section} className={`wrap sec ${styles.archive}`} aria-labelledby="past-experiences" >
    <h2 id="past-experiences" className="h2">Past <span className="serif">experiences.</span></h2>
    <div className={styles.filters} role="group" aria-label="Filter past experiences by city">
      {["all", ...slugs].map(slug => <button type="button" key={slug}
        aria-pressed={selected === slug} onClick={() => setSelected(slug)}>{cityName(slug)}</button>)}
    </div>
    {error ? <div role="alert"><p>{error}</p><button type="button" className="btn btn-white" onClick={reload}>Retry</button></div>
      : loading ? <p role="status">Loading past experiences…</p>
      : visible.length ? visible.map(city => <CityExperiences key={city} city={city} showMorePhotos={selected !== "all"} rows={groups.get(city) ?? []} />)
      : <p>No past experiences in this archive yet.</p>}
  </section>;
}
