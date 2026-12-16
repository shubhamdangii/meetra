"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { CATEGORIES } from "@/lib/data";
import { eventPhotoPath, validPhotoRef, type AlbumListItem } from "@/lib/event-photo-albums";
import { buildJourney, type Journey, type JourneyBooking, type JourneyEvent } from "@/lib/minglos-journey";
import "./minglos-journey.css";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const activityLabel = ({category, custom}: {category:string;custom:string|null}) =>
  custom || (CATEGORIES as {id:string;label:string}[]).find(x => x.id === category)?.label || (category === "other" ? "Something new" : "Other activities");
const labelCity = (slug:string, cities:{slug:string;name:string}[]) => cities.find(c=>c.slug===slug)?.name || slug.split("-").filter(Boolean).map(s=>s[0].toUpperCase()+s.slice(1)).join(" ");

export function MinglosJourney() {
  const { session, me, client } = useAuth();
  if (!session || !me || !client) return null;
  return <JourneySession key={session.user.id+":"+me.id} />;
}

function JourneySession() {
  const { client, me } = useAuth();
  const { cities } = useApp();
  const uid = me?.id;
  const [journey,setJourney] = useState<Journey|null>(null);
  const [error,setError] = useState(false);
  const [albums,setAlbums] = useState<Set<string>|null>(null);
  const [albumError,setAlbumError] = useState(false);
  const [limit,setLimit] = useState(4);
  const version = useRef(0);
  const albumVersion = useRef(0);

  const load = useCallback(async () => {
    if (!client || !uid) return;
    const n = ++version.current;
    try {
      // Owner-filtered, RLS-protected reads, paged so older visits are not silently truncated.
      const bookings: JourneyBooking[] = [];
      let after = 0;
      for (;;) {
        const {data,error} = await client.from("plan_requests").select("id,plan_ref,status,paid_at,refund_status")
          .eq("user_id",uid).eq("status","attended").is("refund_status",null).gt("id",after).order("id").limit(200);
        if(n !== version.current) return;
        if(error) throw error;
        const batch = (data ?? []) as JourneyBooking[];
        bookings.push(...batch);
        if (batch.length < 200) break;
        const next = Number(batch[batch.length-1].id);
        if (!Number.isSafeInteger(next) || next <= after) throw new Error("History pagination");
        after = next;
      }
      const refs = [...new Set(bookings.map(b=>b.plan_ref).filter(Boolean))];
      const metadata: JourneyEvent[] = [];
      for (let i=0;i<refs.length;i+=50) {
        const {data,error} = await client.from("custom_plans").select("plan_ref,title,city_slug,category,category_other,starts_at,ends_at,status,deleted_at,price,price_type,emoji").in("plan_ref",refs.slice(i,i+50));
        if(n !== version.current) return;
        if(error) throw error;
        metadata.push(...((data ?? []) as JourneyEvent[]));
      }
      if(n !== version.current) return;
      setJourney(buildJourney(bookings,metadata,Date.now()));setError(false);
    } catch { if(n === version.current){setJourney(null);setError(true);} }
  },[client,uid]);

  const loadAlbums = useCallback(async () => {
    if (!client || !uid) return;
    const n = ++albumVersion.current;
    try {
      const {data,error} = await client.rpc("my_event_photo_albums");
      if(n !== albumVersion.current) return;
      if(error || !Array.isArray(data)) throw new Error("Album eligibility");
      setAlbums(new Set((data as AlbumListItem[]).filter(a=>validPhotoRef(a.plan_ref)).map(a=>a.plan_ref)));
      setAlbumError(false);
    } catch { if(n === albumVersion.current){setAlbums(null);setAlbumError(true);} }
  },[client,uid]);

  useEffect(()=>{
    const refresh=()=>{if(!document.hidden){void load();void loadAlbums();}};
    refresh();
    const timer=window.setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{++version.current;++albumVersion.current;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[load,loadAlbums]);

  return <section className="mj-panel" id="my-minglos-journey" aria-labelledby="mj-title">
    <header className="mj-head">
      <div><span className="mj-eyebrow">Made of little moments</span><h2 id="mj-title">My Minglos Journey</h2><p>Every meetup, a new memory. Only you can see this.</p></div>
      <span className="mj-stamp" aria-hidden="true">✦</span>
    </header>
    {error ? <div className="mj-empty"><p role="alert">Couldn’t load your journey. Please try again.</p><button type="button" className="btn btn-white btn-sm" onClick={()=>{setError(false);void load();}}>Retry</button></div>
      : !journey ? <p className="mj-loading" role="status">Loading your memories…</p>
      : !journey.events.length ? <div className="mj-empty"><h3>{journey.unavailable ? "Your history is being pieced together" : "Your first memory awaits!"}</h3><p>{journey.unavailable ? "Some past check-ins do not have available event details." : "Join a meetup and check in. Once it ends, your journey begins here."}</p><Link className="btn btn-sun btn-sm" href="/events/">Explore meetups →</Link></div>
      : <>
        <dl className="mj-stats">
          <div><dt>Meetups attended</dt><dd>{journey.events.length}</dd></div>
          <div><dt>Cities explored</dt><dd>{journey.cities.length}</dd></div>
          <div><dt>Photo albums</dt><dd>{albums === null ? "—" : journey.events.filter(e=>albums.has(e.plan_ref)).length}</dd></div>
        </dl>
        {journey.activities.length > 0 && <div className="mj-activities"><h3>Most attended activities</h3><ul>{journey.activities.slice(0,3).map(a=><li key={JSON.stringify([a.category,a.custom])}>{activityLabel(a)} <strong>{a.count}</strong></li>)}</ul></div>}
        {journey.cities.length > 0 && <p className="mj-cities"><strong>Places you've explored:</strong> {journey.cities.map(slug=>labelCity(slug,cities)).join(" · ")}</p>}
        <div className="mj-timeline-head"><h3>Your memories</h3><Link href="/saved/" className="mj-history-link">Your plans →</Link></div>
        <ol className="mj-timeline">{journey.events.slice(0,limit).map(event=><li key={event.plan_ref}>
          <div className="mj-marker" aria-hidden="true">{event.emoji || "✦"}</div>
          <div className="mj-moment"><time dateTime={event.starts_at}>{when.format(new Date(event.starts_at))}</time><h4>{event.title}</h4><p>{labelCity(event.city_slug,cities)} · Checked in</p>
            {albums?.has(event.plan_ref) && <Link className="mj-album" href={eventPhotoPath(event.plan_ref)}>📸 View private photos →</Link>}
          </div>
        </li>)}</ol>
        {limit < journey.events.length && <button type="button" className="btn btn-white btn-sm mj-more" onClick={()=>setLimit(n=>n+8)}>Load more memories ({journey.events.length-limit})</button>}
        {journey.unavailable > 0 && <p className="mj-note">Some older check-ins have unavailable event details and aren't included in these totals.</p>}
        {albumError && <p className="mj-note" role="alert">Couldn’t check photo albums. <button type="button" className="linkish" onClick={()=>void loadAlbums()}>Retry</button></p>}
      </>}
    </section>;
}
