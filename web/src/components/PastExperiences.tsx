"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { cityName, typePhotos } from "@/lib/events";
import { selectPastHighlights } from "@/lib/pastHighlights";
import { pastCityScope, activePastRows } from "@/lib/pastCityScope";
import { useApp } from "./AppProvider";
import { MemoryImage, useHostedMemories, type DiaryRow } from "./Diary";
import { Lightbox } from "./Photos";
import styles from "./past-experiences.module.css";
import type { FlexController } from "./vendor/reactbits/FlexCarousel";

const FlexCarousel = dynamic(() => import("./vendor/reactbits/FlexCarousel"), { ssr: false });

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
});

function photoLabel(row: DiaryRow) {
  return row.photoSource === "listing" ? `Event cover · ${row.title}` : row.photoSource === "album" ? `Photo from ${row.title}` : `Minglos ${row.event_type || row.title} series photo`;
}

function openLabel(row: DiaryRow) {
  return row.photoSource === "album" ? `View album · ${row.photos} photo${row.photos === 1 ? "" : "s"}` : row.photoSource === "listing" ? "View past listing" : "View meetup series photos";
}

function ExperienceControls({ current, openSeries, onStep, canStep = true }: {
  current: DiaryRow; openSeries: (row: DiaryRow) => void; onStep: (direction: number) => void; canStep?: boolean;
}) {
  return <div className={styles.carouselControls}>
    <button type="button" aria-label="Previous experience" disabled={!canStep} onClick={() => onStep(-1)}>←</button>
    <div className={styles.selectedExperience}>
      <strong aria-live="polite">{current.title}</strong>
      <time dateTime={current.starts_at}>{dateFormat.format(new Date(current.starts_at))} · {cityName(current.city_slug)}</time>
      {current.photoSource !== "series"
        ? <Link href={`/past/?diary=${encodeURIComponent(current.plan_ref)}`}
            aria-label={`${openLabel(current)} · ${current.title}`}>{openLabel(current)} →</Link>
        : <button type="button" className={styles.seriesLink}
            aria-label={`View meetup series photos for ${current.title}, ${dateFormat.format(new Date(current.starts_at))}`}
            onClick={() => openSeries(current)}>{openLabel(current)} →</button>}
    </div>
    <button type="button" aria-label="Next experience" disabled={!canStep} onClick={() => onStep(1)}>→</button>
  </div>;
}

function NativeCarousel({ rows, city, openSeries, phone }: {
  rows: DiaryRow[]; city: string; openSeries: (row: DiaryRow) => void; phone: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const activeRef = useRef(0);
  const expandedRef = useRef<number | null>(null);
  const drawFrame = useRef<number | null>(null);
  const lens = useRef<FlexController | null>(null);
  const [lensSize, setLensSize] = useState<{ height: number; gap: number } | null>(null);
  const [lensReady, setLensReady] = useState(false);
  const items = useMemo(() => rows.map(row => ({
    src: row.cover, alt: photoLabel(row), title: row.title,
  })), [rows]);
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = rows[active] ?? rows[0];

  function draw() {
    const rail = track.current;
    const first = rail?.children[0];
    const second = rail?.children[1];
    if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement) || !rail) return;
    const stride = second.offsetLeft - first.offsetLeft;
    if (stride <= 0) return;
    const progress = (rail.scrollLeft + rail.clientWidth / 2 - first.offsetLeft - first.offsetWidth / 2) / stride;
    lens.current?.sync(progress, expandedRef.current);
    Array.from(rail.children).forEach((card, index) => {
      if (!(card instanceof HTMLElement)) return;
      const bend = Math.max(-1, Math.min(1, index - progress));
      card.style.setProperty("--bend", String(bend));
      card.style.setProperty("--bend-depth", String(Math.abs(bend)));
    });
  }

  function scheduleDraw() {
    if (drawFrame.current !== null) return;
    drawFrame.current = requestAnimationFrame(() => { drawFrame.current = null; draw(); });
  }

  function setOpen(index: number | null) {
    expandedRef.current = index;
    setExpanded(index);
    scheduleDraw();
  }

  function stopTracking() {
    if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
  }
  useEffect(() => {
    const rail = track.current;
    if (!rail) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const resize = () => {
      const first = rail.children[0];
      const second = rail.children[1];
      if (!phone || preference.matches || !(first instanceof HTMLElement) || !(second instanceof HTMLElement) || !rail.clientHeight) {
        setLensSize(null);
        setLensReady(false);
      } else {
        const height = first.offsetHeight / rail.clientHeight;
        const gap = second.offsetLeft - first.offsetLeft - first.offsetWidth;
        setLensSize(saved => saved?.height === height && saved.gap === gap ? saved : { height, gap });
      }
      scheduleDraw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(rail);
    preference.addEventListener("change", resize);
    resize();
    return () => {
      observer.disconnect();
      preference.removeEventListener("change", resize);
      if (drawFrame.current !== null) { cancelAnimationFrame(drawFrame.current); drawFrame.current = null; }
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
    };
  }, [phone]);

  function center(index: number) {
    const rail = track.current;
    const card = rail?.children[index];
    if (!rail || !(card instanceof HTMLElement)) return;
    stopTracking();
    activeRef.current = index;
    setActive(index);
    rail.scrollTo({
      left: card.offsetLeft + card.offsetWidth / 2 - rail.clientWidth / 2,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  function trackScroll() {
    scheduleDraw();
    stopTracking();
    scrollTimer.current = setTimeout(() => {
      const rail = track.current;
      if (!rail) return;
      const middle = rail.scrollLeft + rail.clientWidth / 2;
      let nearest = 0;
      let distance = Infinity;
      Array.from(rail.children).forEach((card, index) => {
        if (!(card instanceof HTMLElement)) return;
        const offset = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
        if (offset < distance) { nearest = index; distance = offset; }
      });
      if (nearest === activeRef.current) return;
      activeRef.current = nearest;
      setActive(nearest);
      setOpen(null);
    }, 110);
  }

  function step(direction: number) {
    setOpen(null);
    const next = (activeRef.current + direction + rows.length) % rows.length;
    center(next);
    return next;
  }

  return <div data-experience-rail data-phone-carousel={phone || undefined} role="region" aria-roledescription="carousel" aria-label={`Past event photos · ${cityName(city)} and across Minglos`}>
    <div className={styles.phoneScene} data-phone-lens={lensReady}>
      {lensSize && <div className={styles.phoneLens} inert aria-hidden="true">
        <FlexCarousel items={items} preset="liquid" intro="none" fit="landscape" cardHeight={lensSize.height}
          gap={lensSize.gap} radius={15} captions={false} focusOnClick={false} captureWheel={false}
          nativeScroll ariaLabel="Photo effects" controllerRef={lens}
          onReadyChange={ready => { setLensReady(ready); scheduleDraw(); }} />
      </div>}
      <div ref={track} className={styles.phoneTrack} onScroll={trackScroll} data-expanded={expanded !== null}
        onKeyDown={event => {
          if (event.key === "Escape") setOpen(null);
          if (rows.length > 1 && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
            event.preventDefault();
            const next = step(event.key === "ArrowRight" ? 1 : -1);
            const slide = event.currentTarget.children[next];
            if (slide instanceof HTMLElement) slide.focus({ preventScroll: true });
          }
        }}>
        {rows.map((row, index) => <button type="button" key={row.plan_ref} className={styles.phoneSlide}
          aria-label={`${row.title}, ${cityName(row.city_slug)}, ${dateFormat.format(new Date(row.starts_at))}`}
          aria-current={index === active ? "true" : undefined} aria-expanded={index === expanded}
          onClick={() => { center(index); setOpen(expandedRef.current === index ? null : index); }}>
          <span className={styles.phoneFace}>
            <MemoryImage src={row.cover} alt="" loading="eager" decoding="async" draggable={false} />
          </span>
        </button>)}
      </div>
    </div>
    <ExperienceControls current={current} openSeries={openSeries} onStep={step} canStep={rows.length > 1} />
  </div>;
}

function EventCarousel({ rows, city, fallback, openSeries }: {
  rows: DiaryRow[]; city: string; fallback: ReactNode; openSeries: (row: DiaryRow) => void;
}) {
  const [allowMotion, setAllowMotion] = useState(false);
  const [phone, setPhone] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(0);
  const controller = useRef<FlexController | null>(null);
  const slides = useMemo(() => rows.filter(row => row.cover), [rows]);
  const items = useMemo(() => slides.map(row => ({
    src: row.cover, alt: photoLabel(row), title: row.title, subtitle: dateFormat.format(new Date(row.starts_at)),
  })), [slides]);
  const current = slides[active] ?? slides[0];

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const touchQuery = window.matchMedia("(max-width: 820px), (pointer: coarse)");
    const update = () => {
      setPhone(touchQuery.matches);
      setAllowMotion(!query.matches && !touchQuery.matches);
      if (query.matches || touchQuery.matches) setReady(false);
    };
    update();
    query.addEventListener("change", update);
    touchQuery.addEventListener("change", update);
    return () => {
      query.removeEventListener("change", update);
      touchQuery.removeEventListener("change", update);
    };
  }, []);

  if (!items.length) return fallback;
  const native = <NativeCarousel rows={slides} city={city} openSeries={openSeries} phone={phone} />;
  if (phone || !allowMotion || items.length === 1) return native;
  return <>
    <div className={styles.carouselStage} data-flex-ready={ready}>
      <div className={styles.carouselCanvas} inert={!ready} aria-hidden={!ready}>
        <FlexCarousel items={items} preset="liquid" intro="rise" fit="landscape" cardHeight={.64}
          gap={14} radius={15} captions={false} focusOnClick captureWheel={false}
          ariaLabel={`Past event photos · ${cityName(city)} and across Minglos`} controllerRef={controller}
          onChange={setActive} onReadyChange={setReady} />
      </div>
      {!ready && native}
    </div>
    {ready && current && <ExperienceControls current={current} openSeries={openSeries}
      onStep={direction => controller.current?.stepBy(direction)} />}
  </>;
}

function CityExperiences({ city, rows }: { city: string; rows: DiaryRow[] }) {
  const [gallery,setGallery]=useState<number|null>(null);
  const [grid,setGrid]=useState(false);
  const [series, setSeries] = useState<string[]>([]);
  const [openPhoto, setOpenPhoto] = useState<number | null>(null);
  const visible = useMemo(() => selectPastHighlights(rows, city), [rows, city]);
  const includesOtherCities = visible.some(row => row.city_slug !== city);
  function openSeries(row: DiaryRow) {
    const photos = typePhotos(row.event_type || row.title);
    setSeries([row.cover, ...photos.filter(src => src !== row.cover)]);
    setOpenPhoto(0);
  }

  const cards = <div className={styles.strip}>
    {visible.map(row => <Link key={row.plan_ref} className={styles.card} href={`/past/?diary=${encodeURIComponent(row.plan_ref)}`}>
      <div className={styles.picture}><MemoryImage src={row.cover} alt={photoLabel(row)} loading="lazy" decoding="async" /></div>
      <div className={styles.caption}>
        <time dateTime={row.starts_at}>{dateFormat.format(new Date(row.starts_at))} · {cityName(row.city_slug)}</time>
        <strong>{row.title}</strong><span>{openLabel(row)}</span>
      </div>
    </Link>)}
  </div>;
  return <section className={styles.group} aria-label={`Past experiences: ${cityName(city)}`}>
    <h3>{cityName(city)}</h3>
    {includesOtherCities && <p className="muted">Featuring real past meetups from across Minglos while more local memories are added.</p>}
    {visible.length === 0 ? <p className="muted">Past meetup photos will appear here when available.</p> : <>
      <div className="mg-gallery-switch" role="group" aria-label="Gallery layout">
        <button type="button" aria-pressed={!grid} onClick={()=>setGrid(false)}>Carousel</button>
        <button type="button" aria-pressed={grid} onClick={()=>setGrid(true)}>Photo grid</button>
      </div>
      {grid ? <div className="mg-mosaic">{visible.map((row,i)=>
        <div key={row.plan_ref}>
          <button type="button" aria-label={"Enlarge "+photoLabel(row)+" · "+openLabel(row)} onClick={()=>setGallery(i)}>
            <MemoryImage src={row.cover} alt={photoLabel(row)} loading="lazy" decoding="async" />
            <span className="mg-photo-tag">{row.photoSource==="album" ? row.photos+" photo"+(row.photos===1?"":"s") : row.photoSource==="listing" ? "Event cover" : "Series"}</span>
          </button>
          <Link href={`/past/?diary=${encodeURIComponent(row.plan_ref)}`}>{row.title} ↗</Link>
          <small>{cityName(row.city_slug)} · {dateFormat.format(new Date(row.starts_at))}</small>
        </div>)}</div> : <div id={`recaps-${city}`}>
        <EventCarousel key={visible.map(row => row.plan_ref).join("|")} rows={visible} city={city} fallback={cards} openSeries={openSeries} />
      </div>}
      <Lightbox photos={visible.map(row=>({src:row.cover,caption:row.title+" · "+cityName(row.city_slug)+" · "+dateFormat.format(new Date(row.starts_at)),memory:true,albumRef:row.photoSource==="album"?row.plan_ref:undefined}))} index={gallery} onIndex={setGallery} />
      <Link href="/past/" className="btn btn-white">See all past experiences</Link>
    </>}
    <Lightbox photos={series.map(src => ({ src, caption: "Meetup series photo" }))} index={openPhoto} onIndex={setOpenPhoto} />
  </section>;
}

function CityArchive({ city, activeCities }: { city: string; activeCities: readonly { slug: string }[] }) {
  const { rows, loading, error, reload } = useHostedMemories("all", true);
  if (error) return <div role="alert"><p>{error}</p><button type="button" className="btn btn-white" onClick={reload}>Retry</button></div>;
  if (loading) return <p role="status">Loading past experiences…</p>;
  return <CityExperiences city={city} rows={activePastRows(rows ?? [], activeCities)} />;
}

export default function PastExperiences() {
  const { city } = useApp();
  return <CityGallery key={city} navbarCity={city} />;
}

function CityGallery({ navbarCity }: { navbarCity: string }) {
  const { cities, ready, catalogError, reloadCities } = useApp();
  const [pickedCity, setPickedCity] = useState(navbarCity);
  const { activeCities, selected } = pastCityScope(cities, pickedCity);
  const [nearby, setNearby] = useState(false);
  const gesture = useRef({ id: -1, x: 0, y: 0, moved: false });
  function trackPointer(e: React.PointerEvent<HTMLElement>) {
    const start = gesture.current;
    if (start.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) start.moved = true;
  }
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!section.current || !("IntersectionObserver" in window)) { setNearby(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNearby(true); observer.disconnect(); }
    }, { rootMargin: "600px" });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);
  return <section ref={section}
    onPointerDownCapture={e => {
      gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: !e.isPrimary };
    }}
    onPointerMoveCapture={trackPointer}
    onPointerUpCapture={e => { trackPointer(e); gesture.current.id = -1; }}
    onPointerCancelCapture={() => { gesture.current.moved = true; }}
    onClickCapture={e => {
      if (e.detail && gesture.current.moved) {
        e.preventDefault();
        e.stopPropagation();
      }
    }}
    className={`wrap sec home-past-experiences ${styles.archive}`} aria-labelledby="past-experiences" >
    <h2 id="past-experiences" className="h2">Past <span className="serif">experiences.</span></h2>
    <div className={styles.filters} tabIndex={0} role="group" aria-label="Filter past experiences by city">
      {activeCities.map(({slug}) => <button type="button" key={slug}
        aria-pressed={selected === slug} onClick={() => setPickedCity(slug)}>{cityName(slug)}</button>)}
    </div>
    {selected && nearby ? <CityArchive key={selected} city={selected} activeCities={activeCities} />
      : catalogError && !cities.length ? <div role="alert"><p>Cities couldn’t load.</p><button type="button" className="btn btn-white" onClick={() => void reloadCities()}>Retry</button></div>
      : <p role="status">{nearby && ready && !selected ? "No active city archive available yet." : "Loading past experiences…"}</p>}
  </section>;
}
