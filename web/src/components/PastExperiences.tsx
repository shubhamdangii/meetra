"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cityName } from "@/lib/events";
import { bhilwaraMeetupPhotos } from "@/lib/eventAlbums";
import { selectPastHighlights } from "@/lib/pastHighlights";
import { pastCityScope } from "@/lib/pastCityScope";
import { useApp } from "./AppProvider";
import { Gallery } from "./fx";
import { MemoryImage, useHostedMemories } from "./Diary";
import { Lightbox } from "./Photos";
import styles from "./past-experiences.module.css";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});

const bhilwaraPhotos = bhilwaraMeetupPhotos.map(src => ({ src, caption: "Past Bhilwara meetup" }));

function CityArchive({ city }: { city: string }) {
  const { rows, loading, error, reload } = useHostedMemories(city, true);
  const [grid,setGrid]=useState(false);
  const [gallery,setGallery]=useState<number|null>(null);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  if (error) return <div role="alert"><p>{error}</p><button type="button" className="btn btn-white" onClick={reload}>Retry</button></div>;
  if (loading) return <p role="status">Loading past experiences…</p>;

  const cityLabel = cityName(city);
  const { albums, listings } = selectPastHighlights(rows ?? [], city);
  const communityPhotos = city === "bhilwara";
  const photos = [...albums.map(row=>({src:row.cover,caption:row.title+" · "+cityLabel+" · "+dateFormat.format(new Date(row.starts_at)),ref:row.plan_ref,memory:true,albumRef:row.plan_ref,count:row.photos})),...(communityPhotos?bhilwaraPhotos.map(photo=>({...photo,ref:"",memory:true,count:0})):[])];
  const cards = albums.map(row => (
    <Link key={row.plan_ref} className={styles.card} href={`/past/?diary=${encodeURIComponent(row.plan_ref)}`}>
      <div className={styles.picture}><MemoryImage src={row.cover} alt={`Photo from ${row.title}`} sizes="(max-width: 600px) 82vw, 440px" loading="lazy" decoding="async" draggable={false} /></div>
      <div className={styles.caption}>
        <time dateTime={row.starts_at}>{dateFormat.format(new Date(row.starts_at))}</time>
        <strong>{row.title}</strong>
        <span>View album · {row.photos} photo{row.photos === 1 ? "" : "s"}</span>
      </div>
    </Link>
  ));
  if (communityPhotos) cards.push(
    <button key="bhilwara-community" type="button" className={styles.card} onClick={() => setPhotoIndex(0)}>
      <div className={styles.picture}><MemoryImage src={bhilwaraPhotos[0].src} alt="Photo from an earlier Bhilwara meetup" sizes="(max-width: 600px) 82vw, 440px" loading="lazy" decoding="async" draggable={false} /></div>
      <div className={styles.caption}><strong>Earlier Bhilwara meetups</strong><span>View photos · {bhilwaraPhotos.length} photos</span></div>
    </button>,
  );

  return <section className={styles.group} aria-label={`Past experiences: ${cityLabel}`}>
    <h3>{cityLabel}</h3>
    {photos.length>0 && <div className="mg-gallery-switch" role="group" aria-label="Gallery layout">
      <button type="button" aria-pressed={!grid} onClick={()=>setGrid(false)}>Carousel</button>
      <button type="button" aria-pressed={grid} onClick={()=>setGrid(true)}>Photo grid</button>
    </div>}
    <Lightbox photos={photos} index={gallery} onIndex={setGallery} />
    {grid && photos.length ? <div className="mg-mosaic">{photos.map((photo,i)=>
      <div key={photo.ref||i}><button type="button" aria-label={"Enlarge "+photo.caption} onClick={()=>setGallery(i)}>
        <MemoryImage src={photo.src} alt={photo.caption} sizes="(max-width: 600px) 48vw, 360px" loading="lazy" decoding="async" />
        <span className="mg-photo-tag">{photo.ref ? photo.count+" photo"+(photo.count===1?"":"s") : "Community photo"}</span>
      </button>{photo.ref && <Link href={"/past/?diary="+encodeURIComponent(photo.ref)}>{photo.caption} ↗</Link>}</div>
    )}</div> : cards.length > 1
      ? <Gallery className={styles.carousel} label={`Past event photos in ${cityLabel}`}>{cards}</Gallery>
      : cards.length === 1
        ? <div className={styles.single}>{cards}</div>
        : <div className={styles.empty}>
          <strong>{listings.length ? "Photos coming soon" : "The first memories are still ahead"}</strong>
          <p>{listings.length ? "In the meantime, you can browse past listings below." : "Find an upcoming meetup and make a new memory."}</p>
          {listings.length === 0 && <Link href="/events/" className="btn btn-white">Explore meetups →</Link>}
        </div>}
    {listings.length > 0 && <div className={styles.listings}>
      <h4>Recent past listings</h4>
      <ul>{listings.slice(0, 3).map(row => (
        <li key={row.plan_ref}><Link href={`/past/?diary=${encodeURIComponent(row.plan_ref)}`}>
          <span>{row.title}</span><time dateTime={row.starts_at}>{dateFormat.format(new Date(row.starts_at))}</time>
        </Link></li>
      ))}</ul>
    </div>}
    {albums.length + listings.length > 0 && <Link href={`/past/?city=${encodeURIComponent(city)}`} className="btn btn-white">See all past experiences</Link>}
    {communityPhotos && <Lightbox photos={bhilwaraPhotos.map(photo=>({...photo,memory:true}))} index={photoIndex} onIndex={setPhotoIndex} />}
  </section>;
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
    {selected && nearby ? <CityArchive key={selected} city={selected} />
      : catalogError && !cities.length ? <div role="alert"><p>Cities couldn’t load.</p><button type="button" className="btn btn-white" onClick={() => void reloadCities()}>Retry</button></div>
      : <p role="status">{nearby && ready && !selected ? "No active city archive available yet." : "Loading past experiences…"}</p>}
  </section>;
}
