"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { eventUrl, runningCover, typeCover } from "@/lib/events";
import { pastEventPhoto } from "@/lib/pastEventPhotos";
import { useFeaturedReviews } from "@/lib/publicData";
import { responsiveImage } from "@/lib/responsive-images";
import { useApp } from "./AppProvider";
import { useDiaries } from "./Diary";
import { Gallery } from "./fx";
import { usePublicContentPaths } from "./PublicEventLinks";

function ReviewThumbnail({ photo, cover }: { photo: string | null; cover: string | null }) {
  const brand = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/brand/compact.webp`;
  const preferred = photo || cover || brand;
  const [src, setSrc] = useState(preferred);
  useEffect(() => setSrc(preferred), [preferred]);
  return <img className={`oh-thumb${src === brand ? " oh-brand-thumb" : ""}`}
    src={src} alt={src === brand ? "Minglos" : src === photo ? "Photo from this event" : "Event cover"}
    {...responsiveImage(src, "72px")} width={72} height={72} loading="lazy" decoding="async"
    onError={() => { if (src !== brand) setSrc(brand); }} />;
}
export default function HomepageReviews() {
  const { events: publicPaths } = usePublicContentPaths();
  const { city, byId } = useApp();
  const { data: reviews, loaded } = useFeaturedReviews(city);
  const diaries = useDiaries(city);
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!loaded) return <span data-page-pending="true" aria-hidden="true" />;
  if (!reviews.length) return null;
  return (
    <section className="wrap sec overheard">
      <div className="sec-head"><div><h2 className="h2">Overheard at the table.</h2><p className="muted">Real people. Real Minglos moments.</p></div></div>
      <Gallery label="Reviews" auto={3500}>
        {reviews.map((r, k) => {
          const e = byId(r.plan_ref);
          const title = r.event_title ?? e?.title.split(" · ")[0] ?? "a minglos plan";
          const photo = pastEventPhoto(r.plan_ref, diaries?.find(d => d.plan_ref === r.plan_ref)?.cover);
          const cover = e ? runningCover(e) || e.image || typeCover(e.eventType) || null : null;
          const id = r.first_name + r.created_at + k;
          const comment = r.comment ?? "";
          const long = comment.length > 95, open = expanded === id;
          return (
            <figure key={id} className="oh-card">
              <span className="oh-stars" aria-label={`${r.rating} out of 5`}>{"★".repeat(Math.max(0, Math.min(5, r.rating)))}</span>
              <div className="oh-top">
                <blockquote>“{long && !open ? comment.slice(0, 95).trimEnd() + "…" : comment}”</blockquote>
                <ReviewThumbnail photo={photo} cover={cover} />
              </div>
              {long && <button type="button" className="oh-read" aria-expanded={open} onClick={()=>setExpanded(open ? null : id)}>{open ? "Show less" : "Read full review"}</button>}
              <figcaption>
                <span><b>{r.first_name}</b>{title}</span>
                <Link prefetch={false} href={e ? publicPaths[e.id] ?? eventUrl(e) : "/past/"}>See this plan</Link>
              </figcaption>
            </figure>
          );
        })}
      </Gallery>
    </section>
  );
}
