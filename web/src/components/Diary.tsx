"use client";
// Photo diaries: photos from a past plan, shown as a timeline ("6:50 pm · between points").
// The plan's host or the team adds them (resized in the browser first); everyone can browse.
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { Lightbox, type Photo } from "./Photos";
import { compressImage } from "@/lib/imageCompress";
import { cityName, fmtTime, typePhotos, hash, type MeetEvent, MON, startsAt, eventUrl } from "@/lib/events";
import { useTypeUploads } from "@/lib/eventMedia";
import { getSupabase } from "@/lib/supabase";

export type DiaryRow = { plan_ref: string; title: string; city_slug: string; category: string; starts_at: string; area: string; photos: number; cover: string; first_at: string; last_at: string };
type HostedPlanRow = Pick<DiaryRow, "plan_ref" | "title" | "city_slug" | "category" | "starts_at" | "area"> & { ends_at: string; host_id: number; image_url: string | null };
type P = { id: number; url: string; taken_at: string; caption: string | null };
const DAY = (d: Date) => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const realMemoryPhoto = (url?: string | null): url is string => !!url && !/\/cover\.[^/?#]+(?:[?#]|$)/i.test(url);

/** Host / team: add photos to a plan's diary. */
export function DiaryUploader({ planRef, label = "📸 Add to photo diary" }: { planRef: string; label?: string }) {
  const auth = useAuth(); const { toast } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  async function add(files: FileList | null) {
    if (!files?.length || !auth.client) return;
    let ok = 0; const list = Array.from(files).slice(0, 20);
    for (const [i, f] of list.entries()) {
      setBusy(`${i + 1}/${list.length}`);
      try {
        const taken = new Date(f.lastModified || Date.now()).toISOString();   // phones keep the capture time here
        const small = await compressImage(f, "event");
        const path = `diaries/${planRef}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${small.ext}`;
        const up = await auth.client.storage.from("event-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000" });
        if (up.error) throw new Error(up.error.message);
        const url = auth.client.storage.from("event-media").getPublicUrl(path).data.publicUrl;
        const { error } = await auth.client.rpc("add_event_photo", { p_plan_ref: planRef, p_url: url, p_taken_at: taken, p_caption: null });
        if (error) throw new Error(error.message);
        ok++;
      } catch (e) { toast("⚠️ " + (e as Error).message); if (/start|60 photos|Only the host/.test((e as Error).message)) break; }
    }
    setBusy(null); if (ref.current) ref.current.value = "";
    if (ok) toast(`${ok} photo${ok > 1 ? "s" : ""} added to the diary ✓`);
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <button type="button" disabled={!!busy} onClick={() => ref.current?.click()}>{busy ? `Uploading ${busy}…` : label}</button>
    </>
  );
}

export function useDiaries(city: string | null | undefined) {
  const [rows, setRows] = useState<DiaryRow[] | null>(null);
  useEffect(() => {
    if (city === undefined) return;
    const sb = getSupabase(); if (!sb) { setRows([]); return; }
    let active = true;
    sb.rpc("photo_diaries", { p_city: city }).then(({ data }) => {
      if (active) setRows((data as DiaryRow[]) ?? []);
    });
    return () => { active = false; };
  }, [city]);
  return rows;
}

export function usePastPhoto(city: string | null | undefined) {
  const diaries = useDiaries(city);
  const uploads = useTypeUploads();
  const photoFor = (event: MeetEvent) => {
    const diary = diaries?.find(row => row.plan_ref === event.id)?.cover;
    const isPhoto = (url?: string | null): url is string =>
      !!url && !/\/cover\.[^/?#]+(?:[?#]|$)/i.test(url);
    if (isPhoto(diary)) return diary;
    if (isPhoto(event.photoUrl)) return event.photoUrl;
    const type = event.eventType || event.title.split(" · ")[0];
    const photos = [...(uploads[type] ?? []), ...typePhotos(type)].filter(isPhoto);
    return photos.length ? photos[hash(event.id) % photos.length] : null;
  };
  return { diaries, photoFor };
}

/** Completed, host-run events with an actual uploaded event or diary photo. */
export function useHostedMemories(city: string | null | undefined) {
  const diaries = useDiaries(city);
  const [plans, setPlans] = useState<HostedPlanRow[] | null>(null);
  useEffect(() => {
    if (city === undefined) return;
    let active = true;
    const sb = getSupabase();
    if (!sb) { setPlans([]); return; }
    let query = sb.from("custom_plans").select("plan_ref,title,city_slug,category,starts_at,ends_at,area,host_id,image_url")
      .not("host_id", "is", null).eq("status", "approved").is("deleted_at", null)
      .lt("ends_at", new Date().toISOString()).order("starts_at", { ascending: false }).limit(100);
    if (city) query = query.eq("city_slug", city);
    query.then(({ data }) => { if (active) setPlans((data as HostedPlanRow[]) ?? []); }, () => { if (active) setPlans([]); });
    return () => { active = false; };
  }, [city]);

  const rows = useMemo(() => {
    if (!plans || !diaries) return null;
    const diaryByRef = new Map(diaries.map((d) => [d.plan_ref, d]));
    return plans.flatMap((p) => {
      const diary = diaryByRef.get(p.plan_ref);
      const cover = realMemoryPhoto(diary?.cover) ? diary.cover : realMemoryPhoto(p.image_url) ? p.image_url : null;
      if (!cover) return [];
      return [{ plan_ref: p.plan_ref, title: p.title, city_slug: p.city_slug, category: p.category,
        starts_at: p.starts_at, area: p.area, photos: diary?.photos ?? 0, cover,
        first_at: diary?.first_at ?? p.starts_at, last_at: diary?.last_at ?? p.starts_at } satisfies DiaryRow];
    });
  }, [plans, diaries]);
  return { rows, loading: rows === null };
}

export function DiaryCards({ rows }: { rows: DiaryRow[] }) {
  return (
    <div className="diaries">
      {rows.map((d, i) => (
        <motion.div key={d.plan_ref} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.06 }}>
          <Link className="diary-card" href={`/past/?diary=${encodeURIComponent(d.plan_ref)}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.cover} alt="" loading="lazy" />
            <span className="dc-n">{d.photos ? `${d.photos} photo${d.photos === 1 ? "" : "s"}` : "Event photo"}</span>
            <div><small>{DAY(new Date(d.starts_at))} · {cityName(d.city_slug)}</small><b>{d.title}</b></div>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

/** One plan's diary: photos grouped into moments by time. */
export function DiaryView({ planRef }: { planRef: string }) {
  const auth = useAuth(); const { toast, byId, upcoming } = useApp();
  const [ps, setPs] = useState<P[] | null>(null);
  const [meta, setMeta] = useState<DiaryRow | null>(null);
  const [validMemory, setValidMemory] = useState<boolean | null>(null);
  const [reviews, setReviews] = useState<{ rating: number; comment: string; first_name: string }[]>([]);
  const [avgRating, setAvgRating] = useState<number | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const nextPlan = useMemo(() => {
    if (!meta) return undefined;
    const sameTitle = (s: string) => s.trim().toLowerCase().split(" · ")[0] === meta.title.trim().toLowerCase().split(" · ")[0];
    return upcoming.filter((e) => e.hostId && e.city === meta.city_slug && sameTitle(e.title) && startsAt(e) > new Date()).sort((a, b) => startsAt(a).getTime() - startsAt(b).getTime())[0];
  }, [meta, upcoming]);
  const load = useCallback(() => {
    const sb = getSupabase();
    if (!sb) { setPs([]); setValidMemory(false); return; }
    void Promise.all([
      sb.from("event_photos").select("id,url,taken_at,caption").eq("plan_ref", planRef).order("taken_at"),
      sb.rpc("photo_diaries", { p_city: null }),
      sb.from("custom_plans").select("plan_ref,title,city_slug,category,starts_at,ends_at,area,host_id,status,deleted_at,image_url").eq("plan_ref", planRef).maybeSingle(),
      sb.rpc("plan_reviews", { p_plan_ref: planRef }),
    ]).then(([photoResult, diaryResult, planResult, reviewResult]) => {
      const photoRows = (photoResult.data as P[]) ?? [];
      const diary = ((diaryResult.data as DiaryRow[]) ?? []).find((d) => d.plan_ref === planRef) ?? null;
      const plan = planResult.data as (HostedPlanRow & { status: string; deleted_at: string | null }) | null;
      setPs(photoRows);
      if (plan) {
        const cover = realMemoryPhoto(diary?.cover) ? diary!.cover : realMemoryPhoto(plan.image_url) ? plan.image_url : diary?.cover ?? "";
        setMeta(diary ?? { plan_ref: plan.plan_ref, title: plan.title, city_slug: plan.city_slug, category: plan.category,
          starts_at: plan.starts_at, area: plan.area, photos: 0, cover, first_at: plan.starts_at, last_at: plan.starts_at });
        setValidMemory(!!plan.host_id && plan.status === "approved" && !plan.deleted_at && new Date(plan.ends_at) < new Date());
      } else { setMeta(null); setValidMemory(false); }
      const allReviews = ((reviewResult.data as { rating: number; comment: string; first_name: string }[]) ?? []).filter((r) => r.rating || r.comment?.trim());
      const ratedReviews = allReviews.filter((r) => r.rating > 0);
      setAvgRating(ratedReviews.length ? ratedReviews.reduce((sum, r) => sum + r.rating, 0) / ratedReviews.length : null);
      setReviewCount(allReviews.length);
      setReviews(allReviews.slice(0, 2));
    }).catch(() => { setPs([]); setMeta(null); setValidMemory(false); setReviews([]); setAvgRating(null); setReviewCount(0); });
  }, [planRef]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!auth.client || !auth.session) return;
    // the team or this plan's host may caption / remove photos
    auth.client.rpc("plan_reconfirmed", { p_plan_ref: planRef }).then(({ error }) => setCanEdit(!error));
  }, [auth.client, auth.session, planRef]);

  if (!ps || validMemory === null) return <div className="skeleton" style={{ minHeight: 320 }} />;
  if (!validMemory || !meta || (!ps.length && !meta.cover)) return <section className="diary"><Link className="linkish" href="/past/">‹ Past nights</Link><h1>Memory not available</h1><p className="muted">This page is only for completed, host-run meetups with shared photos.</p></section>;
  const ev = byId(planRef);
  // a new moment starts after a 20-minute gap
  const groups: P[][] = [];
  ps.forEach((p, i) => { if (!i || new Date(p.taken_at).getTime() - new Date(ps[i - 1].taken_at).getTime() > 20 * 60e3) groups.push([p]); else groups[groups.length - 1].push(p); });
  const photos: Photo[] = ps.length ? ps.map((p) => ({ src: p.url, caption: p.caption ?? undefined })) : [{ src: meta.cover, caption: "From the meetup" }];
  const idx = (p: P) => ps.indexOf(p);
  const t = (s: string) => fmtTime(new Date(s));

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
    <section className="diary">
      <Link className="linkish" href="/past/">‹ All photo diaries</Link>
      <span className="eyebrow">{meta ? `${DAY(new Date(meta.starts_at))} · ${meta.area}, ${cityName(meta.city_slug)}` : "Photo diary"}</span>
      <h1>{meta?.title ?? ev?.title ?? "Photo diary"}</h1>
      <p className="muted">{ps.length ? `${ps.length} photo${ps.length === 1 ? "" : "s"}, from ${t(ps[0].taken_at)} to ${t(ps[ps.length - 1].taken_at)}.` : "A photo memory from this meetup."}</p>
      {canEdit && <div className="acts" style={{ margin: "8px 0" }}><DiaryUploader planRef={planRef} label="📸 Add more photos" /></div>}
      {!ps.length && <div className="diary-cover-memory"><figure><button type="button" onClick={() => setOpen(0)} aria-label="Open meetup photo"><img src={meta.cover} alt={`Memory from ${meta.title}`} loading="lazy" /></button><figcaption>From the meetup</figcaption></figure></div>}
      {!!ps.length && <ol className="d-moments">
        {groups.map((g) => (
          <li key={g[0].id}>
            <div className="m-time"><b>{t(g[0].taken_at)}{g.length > 1 && t(g[g.length - 1].taken_at) !== t(g[0].taken_at) ? ` – ${t(g[g.length - 1].taken_at)}` : ""}</b><small>{g.length} photo{g.length > 1 ? "s" : ""}</small></div>
            <div className={`m-grid n${Math.min(g.length, 3)}`}>
              {g.map((p) => (
                <figure key={p.id}>
                  <button type="button" onClick={() => setOpen(idx(p))} aria-label="Open photo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={p.caption ?? ""} loading="lazy" />
                  </button>
                  <figcaption><small>{t(p.taken_at)}</small>{p.caption && <span> · {p.caption}</span>}
                    {canEdit && <span className="m-edit"><button onClick={() => caption(p)}>✏️</button><button onClick={() => remove(p)}>🗑</button></span>}</figcaption>
                </figure>
              ))}
            </div>
          </li>
        ))}
      </ol>}
      <Lightbox photos={photos} index={open} onIndex={setOpen} />
      <div className="diary-next"><b>Next meetup</b><span>{nextPlan ? `${nextPlan.date.getDate()} ${MON[nextPlan.date.getMonth()]} · ${nextPlan.time} · ${nextPlan.area}` : "Next date is being planned."}</span>{nextPlan && <Link href={eventUrl(nextPlan)}>See details →</Link>}</div>
      <section className="diary-reviews" aria-label="Guest reviews">
        <div className="diary-review-head">
          <div className="diary-review-title"><span aria-hidden="true">✦</span><div><h2>Guest feedback</h2><p>Notes and ratings from people who joined</p></div></div>
          {avgRating !== null ? <span className="diary-rating"><b>★ {avgRating.toFixed(1)}</b><small>/ 5 · {reviewCount} review{reviewCount === 1 ? "" : "s"}</small></span> : <span className="diary-no-rating"><span aria-hidden="true">☆</span> No ratings yet</span>}
        </div>
        {reviews.length > 0 ? reviews.map((r, i) => <p key={`${r.first_name}-${i}`}><span aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}</span>{r.comment?.trim() ? <> “{r.comment}”</> : null} <small>— {r.first_name}</small></p>) : <div className="diary-review-empty"><span className="diary-empty-mark" aria-hidden="true">✎</span><div><b>The first note is still to come</b><p>Attendee reviews will appear here as they’re shared.</p></div></div>}
      </section>
      <div className="past-host-invite"><span className="eyebrow">Make the next memory</span><h2>Want to host one too?</h2><p>Bring an idea. We’ll help you bring people together.</p><Link className="btn btn-ink" href="/host/">Host a meetup →</Link></div>
    </section>
  );
}
