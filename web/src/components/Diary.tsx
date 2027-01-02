"use client";
import "./memories.css";
// Photo diaries: photos from a past plan, shown as a timeline ("6:50 pm · between points").
// The plan's host or the team adds them (resized in the browser first); everyone can browse.
import { motion } from "framer-motion";
import Link from "next/link";
import { CONFIG } from "@/lib/config";
import { responsiveImage } from "@/lib/responsive-images";
import { useSeoHead } from "@/lib/useSeoHead";
import { usePublicContentPaths } from "./PublicEventLinks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { bhilwaraMeetupPhotos, eventAlbumPhotos } from "@/lib/eventAlbums";
import { Lightbox, type Photo } from "./Photos";
import { Gallery } from "./fx";
import { compressImage } from "@/lib/imageCompress";
import { bookingState, cityName, endsAt, eventUrl, fmtTime, isDiscoveryEvent, isPublicEventTitle, typePhotos, type MeetEvent } from "@/lib/events";
import { isPastEventPhoto, pastEventPhoto } from "@/lib/pastEventPhotos";
import { getSupabase } from "@/lib/supabase";
import { publicArchiveArea } from "@/lib/pastHighlights";

export type DiaryRow = { plan_ref: string; title: string; city_slug: string; category: string; starts_at: string; area: string; photos: number; cover: string; first_at: string; last_at: string; host_id?: number | null; event_type?: string | null; photoSource?: "album" | "listing" };
import { isPastSoloEvent } from "@/lib/tribes";
type HostedPlanRow = Pick<DiaryRow, "plan_ref" | "title" | "city_slug" | "category" | "starts_at" | "area"> & { tags?: string[] | null; ends_at: string; host_id: number | null; status: string; deleted_at: string | null; is_active?: boolean; event_type?: string | null };
type P = { id: number; url: string; taken_at: string; caption: string | null };
const DAY = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });

export function MemoryImage({ src, alt, sizes, srcSet, ...props }: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return failed ? <span className="memory-photo-unavailable" role="img" aria-label={alt || "Meetup photo unavailable"}>Photo unavailable</span> : <img {...props} {...(srcSet ? { srcSet, sizes } : typeof src === "string" ? responsiveImage(src, sizes ?? "(max-width: 600px) 100vw, 680px") : {})} src={src} alt={alt || "Meetup photo"} onError={() => setFailed(true)} />;
}

/** Host / team: add photos to a plan's diary. */
export function DiaryUploader({ planRef, label = "📸 Add to photo diary" }: { planRef: string; label?: string }) {
  const auth = useAuth(); const { toast } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const uploadLock = useRef(false);
  async function add(files: FileList | null) {
    if (!files?.length || !auth.client || uploadLock.current) return;
    uploadLock.current = true;
    let ok = 0; const list = Array.from(files).slice(0, 20);
    for (const [i, f] of list.entries()) {
      setBusy(`${i + 1}/${list.length}`);
      let uploadedPath: string | null = null;
      try {
        const taken = new Date(f.lastModified || Date.now()).toISOString();   // phones keep the capture time here
        const small = await compressImage(f, "event");
        const path = `diaries/${planRef}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${small.ext}`;
        const up = await auth.client.storage.from("event-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000" });
        if (up.error) throw new Error(up.error.message);
        uploadedPath = path;
        const url = auth.client.storage.from("event-media").getPublicUrl(path).data.publicUrl;
        const { error } = await auth.client.rpc("add_event_photo", { p_plan_ref: planRef, p_url: url, p_taken_at: taken, p_caption: null });
        if (error) throw new Error(error.message);
        uploadedPath = null; ok++;
      } catch (e) { if (uploadedPath) { try { await auth.client.storage.from("event-media").remove([uploadedPath]); } catch {} } toast("⚠️ " + (e as Error).message); if (/start|60 photos|Only the host/.test((e as Error).message)) break; }
    }
    uploadLock.current = false; setBusy(null); if (ref.current) ref.current.value = "";
    if (ok) toast(`${ok} photo${ok > 1 ? "s" : ""} added to the diary ✓`);
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <button type="button" disabled={!!busy} onClick={() => ref.current?.click()}>{busy ? `Uploading ${busy}…` : label}</button>
    </>
  );
}

function useDiaryCatalog(city: string | null | undefined, fullArchive = false) {
  const [rows, setRows] = useState<DiaryRow[] | null>(null), [error, setError] = useState("");
  const [loadedCity, setLoadedCity] = useState(city);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    setRows(null); setError("");
    if (city === undefined) return;
    const sb = getSupabase(); if (!sb) { setRows([]); setLoadedCity(city); return; }
    let active = true;
    async function loadDiaries() {
      const collected: DiaryRow[] = [];
      const pageSize = 100;
      do {
        let query = sb!.rpc("photo_diaries", { p_city: city === "all" ? null : city });
        if (fullArchive) query = query.order("starts_at", { ascending: false }).order("plan_ref")
          .range(collected.length, collected.length + pageSize - 1);
        const { data, error } = await query;
        if (!active) return;
        if (error) throw error;
        const page = Array.isArray(data) ? data as DiaryRow[] : [];
        collected.push(...page);
        if (!fullArchive || page.length < pageSize) break;
      } while (active);
      setLoadedCity(city); setRows(collected);
    }
    void loadDiaries().catch(() => { if (active) { setLoadedCity(city); setRows([]); setError("Memories couldn’t load. Please retry."); } });
    return () => { active = false; };
  }, [city, revision, fullArchive]);
  return { rows: loadedCity === city ? rows : null, error: loadedCity === city ? error : "", reload: () => setRevision(v => v+1) };
}
export function useDiaries(city: string | null | undefined) { return useDiaryCatalog(city).rows; }

export function usePastPhoto(city: string | null | undefined) {
  const diaries = useDiaries(city);
  const photoFor = (event: MeetEvent) => pastEventPhoto(event.id, diaries?.find(row => row.plan_ref === event.id)?.cover);
  return { diaries, photoFor };
}

/** Archived real event listings; photos remain optional and never imply attendance. */
export function useHostedMemories(city: string | null | undefined, fullArchive = false, soloOnly = false) {
  const { all } = useApp();
  const catalog = useDiaryCatalog(city, fullArchive);
  const diaries = catalog.rows;
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [plans, setPlans] = useState<HostedPlanRow[] | null>(null);
  const archiveCutoff = useRef(0);
  useEffect(() => {
    setPlans(null); setError("");
    if (city === undefined) return;
    let active = true;
    const sb = getSupabase();
    if (!sb) { setPlans([]); return; }
    archiveCutoff.current = Date.now();
    const cutoff = new Date(archiveCutoff.current).toISOString();
    async function loadPlans() {
      const collected: HostedPlanRow[] = [];
      const pageSize = 100;
      do {
        let query = sb!.from("custom_plans").select("plan_ref,title,city_slug,category,starts_at,ends_at,area,host_id,status,deleted_at,event_type,is_active,tags")
          .eq("status", "approved").is("deleted_at", null).lte("ends_at", cutoff)
          .order("starts_at", { ascending: false }).order("plan_ref")
          .range(collected.length, collected.length + pageSize - 1);
        if (fullArchive) query = query.eq("is_active", true);
        if (city && city !== "all") query = query.eq("city_slug", city);
        const { data, error } = await query;
        if (!active) return;
        if (error) throw error;
        collected.push(...(data ?? []));
        if (!fullArchive || (data?.length ?? 0) < pageSize) break;
      } while (active);
      setPlans(collected);
    }
    void loadPlans().catch(() => { if (active) { setPlans([]); setError("Past events couldn’t load. Please retry."); } });
    return () => { active = false; };
  }, [city, revision, fullArchive]);

  useEffect(() => {
    if (!fullArchive || city === undefined) return;
    const now = Date.now();
    let nextEnd = Infinity;
    for (const event of all) {
      if (!isDiscoveryEvent(event) || (city && city !== "all" && event.city !== city)) continue;
      const end = endsAt(event).getTime();
      if (end > archiveCutoff.current && end < nextEnd) nextEnd = end;
    }
    if (!Number.isFinite(nextEnd)) return;
    const refresh = () => setRevision(value => value + 1);
    const timer = window.setTimeout(refresh, Math.max(100, Math.min(nextEnd - now + 100, 86_400_000)));
    const onVisible = () => {
      if (!document.hidden && Date.now() >= nextEnd) {
        window.clearTimeout(timer);
        refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [all, city, fullArchive, revision]);

  const rows = useMemo(() => {
    if (!plans || !diaries) return null;
    const diaryByRef = new Map(diaries.map((d) => [d.plan_ref, d]));
    return plans.flatMap((p) => {
      if (soloOnly && !isPastSoloEvent(p.tags ?? [])) return [];
      if (!isPublicEventTitle(p.title) || p.is_active === false || p.status !== "approved" || p.deleted_at || !Number.isFinite(Date.parse(p.ends_at)) || Date.parse(p.ends_at) > Date.now()) return [];
      const diary = diaryByRef.get(p.plan_ref);
      const album = eventAlbumPhotos(p.plan_ref);
      const cover = pastEventPhoto(p.plan_ref, diary && diary.photos > 0 ? diary.cover : null);
      if (!cover && !fullArchive) return [];
      return [{ plan_ref: p.plan_ref, title: p.title, city_slug: p.city_slug, category: p.category,
        starts_at: p.starts_at, area: publicArchiveArea(p.area), photos: (isPastEventPhoto(diary?.cover) ? diary?.photos ?? 0 : 0) + album.length, cover: cover ?? "",
        photoSource: cover ? "album" : "listing",
        first_at: diary?.first_at ?? p.starts_at, last_at: diary?.last_at ?? p.starts_at, host_id: p.host_id, event_type: p.event_type } satisfies DiaryRow];
    });
  }, [plans, diaries, fullArchive, soloOnly, city]);
  return { rows, loading: rows === null, error: error || catalog.error, reload: () => { catalog.reload(); setRevision(v => v+1); } };
}

// Reuse existing public gallery photos for the Solo archive only. The activity
// match is illustrative; these files are never added to an event's own album.
const communityPhotoType: Record<string, string> = {
  books: "Books & Bites",
  chai: "2AM Deep Talks",
  music: "Open Mic",
  night: "Open Mic",
  games: "Boards & Chai",
};

function soloCommunityCover(row: DiaryRow, index: number) {
  const photos = [...typePhotos(row.event_type), ...typePhotos(communityPhotoType[row.category])].filter(isPastEventPhoto);
  return photos.length ? photos[index % photos.length] : bhilwaraMeetupPhotos[index % bhilwaraMeetupPhotos.length];
}

export function DiaryCards({ rows, showCommunityCovers = false }: { rows: DiaryRow[]; showCommunityCovers?: boolean }) {
  const { memories } = usePublicContentPaths();
  return (
    <div className="diaries">
      {rows.map((d, i) => {
        const communityCover = !d.cover && showCommunityCovers ? soloCommunityCover(d, i) : undefined;
        const cover = d.cover || communityCover;
        return (
          <motion.div key={d.plan_ref} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.06 }}>
            <Link className="diary-card" href={memories[d.plan_ref] ?? `/past/?diary=${encodeURIComponent(d.plan_ref)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {cover ? <MemoryImage src={cover} alt={communityCover ? "Photo from another Minglos meetup" : ""} loading="lazy" /> : <span className="memory-photo-unavailable">No photos yet</span>}
              <span className="dc-n">{communityCover ? "Community photo" : d.photos ? `${d.photos} photo${d.photos === 1 ? "" : "s"}` : d.photoSource === "album" ? "Event photo" : "Event listing"}</span>
              <div><small>{DAY(new Date(d.starts_at))} · {cityName(d.city_slug)}</small><b>{d.title}</b></div>
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}

/** Compact archive entries for meetups without a shared photo album. */
export function PastListingRows({ rows }: { rows: readonly DiaryRow[] }) {
  const { memories } = usePublicContentPaths();
  return (
    <ul className="past-listing-rows">
      {rows.map(d => (
        <li key={d.plan_ref}>
          <Link className="past-listing-row" href={memories[d.plan_ref] ?? `/past/?diary=${encodeURIComponent(d.plan_ref)}`}>
            <div className="past-listing-copy">
              <b>{d.title}</b>
              <small>{DAY(new Date(d.starts_at))}{d.area ? ` · ${d.area}` : ""} · {cityName(d.city_slug)}</small>
            </div>
            <span className="past-listing-status">No photos yet</span>
            <span className="past-listing-arrow" aria-hidden="true">›</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One plan's diary: photos grouped into moments by time. */
export function DiaryView({ planRef, initialSummary }: { planRef: string; initialSummary?: React.ReactNode }) {
  const auth = useAuth(); const { toast, byId, upcoming } = useApp();
  const { hosts, memories } = usePublicContentPaths();
  const [ps, setPs] = useState<P[] | null>(null);
  const [meta, setMeta] = useState<DiaryRow | null>(null);
  const [validMemory, setValidMemory] = useState<boolean | null>(null);
  const [reviews, setReviews] = useState<{ rating: number; comment: string; first_name: string }[]>([]);
  const [avgRating, setAvgRating] = useState<number | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [hostName, setHostName] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loadError, setLoadError] = useState("");
  useSeoHead(meta && !initialSummary && validMemory && memories[planRef]
    ? { title: `${meta.title} · Past meetup · ${CONFIG.brand}`, canonical: CONFIG.siteUrl + memories[planRef] }
    : null);
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => setRevision(v => v+1), []);
  useEffect(() => {
    let active = true; setLoadError("");
    const sb = getSupabase();
    if (!sb) { setPs([]); setValidMemory(false); return; }
    void Promise.all([
      sb.from("event_photos").select("id,url,taken_at,caption").eq("plan_ref", planRef).order("taken_at"),
      sb.rpc("photo_diaries", { p_city: null }),
      sb.from("custom_plans").select("plan_ref,title,city_slug,category,starts_at,ends_at,area,host_id,status,deleted_at,event_type,is_active").eq("plan_ref", planRef).maybeSingle(),
      sb.rpc("plan_reviews", { p_plan_ref: planRef }),
      sb.rpc("plan_review_summary", { p_plan_ref: planRef }),
    ]).then(async ([photoResult, diaryResult, planResult, reviewResult, summaryResult]) => {
      if (!active) return;
      for (const result of [photoResult, diaryResult, planResult, reviewResult, summaryResult]) if (result.error) throw result.error;
      const photoRows = ((photoResult.data as P[]) ?? []).filter(p => isPastEventPhoto(p.url));
      const diary = ((diaryResult.data as DiaryRow[]) ?? []).find((d) => d.plan_ref === planRef) ?? null;
      const plan = planResult.data as (HostedPlanRow & { status: string; deleted_at: string | null }) | null;
      const hostResult = plan?.host_id ? await sb.from("host_profiles").select("name").eq("id", plan.host_id).maybeSingle() : null;
      if (!active) return;
      setHostName((hostResult?.data as { name?: string } | null)?.name ?? null);
      setPs(photoRows);
      if (plan) {
        const cover = pastEventPhoto(planRef, photoRows[0]?.url) ?? "";
        setMeta({ ...(diary ?? { plan_ref: plan.plan_ref, title: plan.title, city_slug: plan.city_slug, category: plan.category,
          starts_at: plan.starts_at, area: plan.area, photos: 0, cover, first_at: plan.starts_at, last_at: plan.starts_at }), cover, area: publicArchiveArea(plan.area), host_id: plan.host_id, event_type: plan.event_type });
        setValidMemory(isPublicEventTitle(plan.title) && plan.is_active !== false && plan.status === "approved" && !plan.deleted_at && new Date(plan.ends_at) <= new Date());
      } else { setMeta(null); setValidMemory(false); }
      const allReviews = ((reviewResult.data as { rating: number; comment: string; first_name: string }[]) ?? []).filter((r) => Number.isInteger(Number(r.rating)) && Number(r.rating) >= 1 && Number(r.rating) <= 5);
      const summary = summaryResult.data as { avg_rating: number | string | null; rating_count: number; review_count: number } | null;
      const avg = Number(summary?.avg_rating);
      setAvgRating(Number(summary?.rating_count) > 0 && Number.isFinite(avg) && avg >= 1 && avg <= 5 ? avg : null);
      setReviewCount(Number(summary?.review_count) || 0);
      setReviews(allReviews.slice(0, 2));
    }).catch(() => { if (active) setLoadError("This memory couldn’t load. Please retry."); });
    return () => { active = false; };
  }, [planRef, revision]);
  useEffect(() => {
    setCanEdit(false);
    if (!auth.client || !auth.session) return;
    let active = true;
    // the team or this plan's host may caption / remove photos
    void Promise.resolve(auth.client.rpc("plan_reconfirmed", { p_plan_ref: planRef })).then(({ error }) => { if (active) setCanEdit(!error); }).catch(() => {});
    return () => { active = false; };
  }, [auth.client, auth.session, planRef]);

  if (loadError) return <section className="diary" role="alert"><p>{loadError}</p><button className="btn btn-white" onClick={load}>Retry</button></section>;
  if (!ps || validMemory === null) return initialSummary ?? <div className="skeleton" style={{ minHeight: 320 }} />;
  const album = eventAlbumPhotos(planRef);
  if (!validMemory || !meta) return <section className="diary"><Link className="linkish" href="/past/">‹ Past nights</Link><h1>Memory not available</h1><p className="muted">This page is only for past approved, public meetups.</p></section>;
  const ev = byId(planRef);
  const next = upcoming.find(e => e.city === meta.city_slug && bookingState(e) === "open" && ((meta.event_type && e.eventType === meta.event_type) || e.title === meta.title));
  // Use each source only once; ignore query/fragment variations of the same media URL.
  const photoKey = (src: string) => {
    try { const u = new URL(src, "https://minglos.in"); return u.origin + u.pathname; }
    catch { return src.split(/[?#]/)[0]; }
  };
  const photos: (Photo & { uploaded?: P })[] = [];
  const seen = new Set<string>();
  const addPhoto = (p: Photo & { uploaded?: P }) => {
    const key = photoKey(p.src);
    if (!seen.has(key)) { seen.add(key); photos.push(p); }
  };
  ps.forEach(p => addPhoto({ src: p.url, caption: p.caption ?? undefined, uploaded: p }));
  album.forEach(src => addPhoto({ src }));
  if (!photos.length && meta.cover) addPhoto({ src: meta.cover, caption: "From the meetup" });
  const singleGallery = photos.length <= 4;
  const storyCount = singleGallery ? 0 : photos.length >= 8 ? 3 : 2;
  const boothEnd = photos.length >= 8 ? storyCount + 3 : photos.length;
  const thumbnail = (p: Photo, i: number, extra = 0) => (
    <button type="button" className="diary-thumb" key={i} onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1} of ${photos.length}${p.caption ? `: ${p.caption}` : ""}`}>
      <MemoryImage src={p.src} alt={p.caption ?? `Photo from ${meta.title}`} sizes="(max-width: 600px) 160px, 240px" loading="lazy" decoding="async" draggable={false} />
      {extra > 0 && <span className="diary-more" aria-hidden="true">+{extra}</span>}
    </button>
  );

  async function caption(p: P) {
    const c = prompt("Caption for this photo (max 80 characters)", p.caption ?? ""); if (c === null || !auth.client) return;
    const { error } = await auth.client.rpc("edit_event_photo", { p_id: p.id, p_caption: c, p_delete: false });
    if (error) return toast("⚠️ " + error.message); load();
  }
  async function remove(p: P) {
    if (!confirm("Remove this photo from the diary?") || !auth.client) return;
    const { error } = await auth.client.rpc("edit_event_photo", { p_id: p.id, p_caption: null, p_delete: true });
    if (error) return toast("⚠️ " + error.message); toast("Photo removed"); load();
  }

  return (
    <section className="diary" data-ui-polish="memory">
      <Link className="linkish" href="/past/">‹ All photo diaries</Link>
      <h1>{meta?.title ?? ev?.title ?? "Photo diary"}</h1>
      <dl className="diary-facts" aria-label="Meetup details">
        <div>
          <dt>Host</dt>
          <dd>{meta.host_id && hostName ? <Link href={hosts[meta.host_id] ?? `/host-profile/?id=${meta.host_id}`}>{hostName}</Link> : hostName ?? "Host details will be added soon"}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd><time dateTime={meta.starts_at}>{DAY(new Date(meta.starts_at))}</time></dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd><time dateTime={meta.starts_at}>{fmtTime(new Date(meta.starts_at))}</time></dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>{[meta.area, cityName(meta.city_slug)].filter(Boolean).join(", ")}</dd>
        </div>
      </dl>
      {canEdit && <div className="acts" style={{ margin: "8px 0" }}><DiaryUploader planRef={planRef} label="📸 Add more photos" /></div>}
      {!photos.length ? <p className="muted">No event photos have been shared yet.</p> :
        <>
          <div className="diary-gallery-header"><h2>Event photos <small>({photos.length})</small></h2><button className="diary-view-all" type="button" onClick={() => setOpen(0)}>View all photos</button></div>
          <div className={`diary-photo-layout${singleGallery ? " diary-single" : ""}`}>
            {singleGallery ? <section className="diary-photo-panel" aria-label="Photo Gallery">
              <Gallery className="diary-booth" label="Event photos">{photos.map((p, i) => thumbnail(p, i))}</Gallery>
            </section> : <>
              <section className="diary-photo-panel" aria-label="Storyboard">
                <div className="diary-photo-head"><h2>Storyboard</h2><small>Highlights</small></div>
                <div className={`diary-story n${storyCount}`}>{photos.slice(0, storyCount).map((p, i) => thumbnail(p, i))}</div>
              </section>
              <section className="diary-photo-panel" aria-label="Photo Booth">
                <div className="diary-photo-head"><h2>Photo Booth</h2><small>{boothEnd - storyCount} photos</small></div>
                <Gallery className="diary-booth" label="Photo booth strip">{photos.slice(storyCount, boothEnd).map((p, i) => thumbnail(p, i + storyCount))}</Gallery>
              </section>
              {photos.length > boothEnd && <section className="diary-photo-panel diary-photo-diary" aria-label="Photo Diary">
                <div className="diary-photo-head"><h2>Photo Diary</h2><small>{photos.length - boothEnd} more photos</small></div>
                <Gallery className="diary-booth diary-remaining" label="Remaining event photos">{photos.slice(boothEnd).map((p, i) => thumbnail(p, i + boothEnd))}</Gallery>
              </section>}
            </>}
          </div>
          {ps.length > 0 && <details className="diary-timeline"><summary>{canEdit ? "Photo captions and editing" : "Photo captions and times"}</summary>
            <div className="diary-timeline-list">{ps.map(p => {
              const i = photos.findIndex(photo => photoKey(photo.src) === photoKey(p.url));
              return <div key={p.id} className="diary-timeline-row">
                <button type="button" className="diary-view-all" onClick={() => setOpen(i)}>Photo {i+1}</button>
                <div><small>{fmtTime(new Date(p.taken_at))}</small>{p.caption && <p>{p.caption}</p>}
                  {canEdit && <div className="m-edit"><button type="button" aria-label={`Edit caption for photo ${i+1}`} onClick={() => caption(p)}>✏️</button><button type="button" aria-label={`Remove photo ${i+1}`} onClick={() => remove(p)}>🗑</button></div>}</div>
              </div>;
            })}</div>
          </details>}
        </>}
      <Lightbox photos={photos} index={open} onIndex={setOpen} />
      <section className="diary-reviews" aria-label="Guest reviews">
        <div className="diary-review-head">
          <div className="diary-review-title"><span aria-hidden="true">✦</span><div><h2>Guest feedback</h2><p>Notes and ratings from people who joined</p></div></div>
          {avgRating !== null ? <span className="diary-rating"><b>★ {avgRating.toFixed(1)}</b><small>/ 5 · {reviewCount} review{reviewCount === 1 ? "" : "s"}</small></span> : <span className="diary-no-rating"><span aria-hidden="true">☆</span> No ratings yet</span>}
        </div>
        {reviews.length > 0 ? reviews.map((r, i) => <p key={`${r.first_name}-${i}`}><span aria-label={`${r.rating} out of 5`}>{"★".repeat(Number(r.rating))}</span>{r.comment?.trim() ? <> “{r.comment}”</> : null} <small>— {r.first_name}</small></p>) : <div className="diary-review-empty"><span className="diary-empty-mark" aria-hidden="true">✎</span><div><b>The first note is still to come</b><p>Attendee reviews will appear here as they’re shared.</p></div></div>}
      </section>
      <section className="diary-next"><h2>Make the next memory</h2><p>{next ? "Another meetup is coming up." : "The next date hasn’t been announced yet."}</p><Link className="btn btn-sun" href={next ? eventUrl(next) : "/events/"}>{next ? "View the next meetup" : "Browse upcoming plans"}</Link><Link className="btn btn-white" href="/host/">Host one too</Link></section>
    </section>
  );
}
