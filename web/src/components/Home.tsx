"use client";
// Interactive parts of the home page.
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { gamePath } from "@/lib/public-pages";
import { usePublicContentPaths } from "./PublicEventLinks";
import { useRouter } from "next/navigation";
import { type CSSProperties, type Ref, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useApp } from "./AppProvider";
import { Chips, Empty, EventCard, FitLine, HostAv, Poster, Reveal, ease } from "./ui";
import { buzz, CountUp, Gallery, Wavy } from "./fx";
import { CONFIG } from "@/lib/config";
import { CATEGORIES, REVIEWS } from "@/lib/data";
import { NotHost } from "./host/useIsHost";
import { DOW, MON, PRICE_BANDS, bookingClosesAt, bookingState, endsAt, isExploreEvent, eventPhase, eventSeriesKey, priceOk, priceShort, hasFreeBooking, bookingPriceText, bookingPriceLabel, type MeetEvent, cityName, eventUrl, hostLine, hostNames, momentPhotos, relDay, typeImages, startsAt, runningCover } from "@/lib/events";
import { MemoryImage, useHostedMemories } from "./Diary";
import { PhotoStrip } from "./Photos";
import { isReal, useFeaturedReviews, useHostCount, usePublicHosts, type PublicHost } from "@/lib/publicData";
import { cityCenter as cityCenterFor, areaPoint, kmBetween } from "@/lib/geo";
import { usePlanCounts, type PlanCount } from "@/lib/eventMedia";
import { AreaMap } from "./AreaMap";
import { filterLandingEvents } from "@/lib/landing-discovery";
import { selectHeroCards } from "@/lib/heroCards";
import { HOME_H1 as SEO_H1 } from "@/lib/seo";
import { DEFAULT_TRENDING_GAME, trendingGame, trendingCover } from "@/lib/trending-games";
import { getSupabase } from "@/lib/supabase";
import { HeroSanta } from "./HeroSanta";
import santaStyles from "./HeroSanta.module.css";

import CircularCarousel, { type CarouselController } from "./vendor/reactbits/CircularCarousel";

/* ---------- hero: a stack of upcoming plans that shuffles itself ---------- */
const STACK_POS = [
  { x: 0.5, y: 30, rotate: -3, scale: 1, z: 3, opacity: 1 },
  { x: 1, y: 0, rotate: 8, scale: 0.92, z: 2, opacity: 1 },
  { x: 0, y: 10, rotate: -11, scale: 0.88, z: 1, opacity: 1 },
  { x: 0.5, y: 60, rotate: 0, scale: 0.8, z: 0, opacity: 0 },
];
export function HeroStack() {
  const { ready, upcoming, inCity, today } = useApp();
  const picks = useMemo(() => {
    const out: MeetEvent[] = []; const seen = new Set<string>();
    const pool = upcoming.filter(inCity); const sorted = [...pool.filter((e) => e.image), ...pool.filter((e) => !e.image)];
    for (const e of sorted) { if (!seen.has(e.cat)) { seen.add(e.cat); out.push(e); } if (out.length === 4) break; }
    return out;
  }, [upcoming, inCity]);
  const [turn, setTurn] = useState(0);
  const [mobile, setMobile] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState(0);
  useEffect(() => {
    const m = () => { setMobile(window.innerWidth <= 720); setStageW(stage.current?.clientWidth ?? 0); }; m(); window.addEventListener("resize", m);
    const t = setInterval(() => { if (!document.hidden) setTurn((x) => x + 1); }, 3600);
    return () => { clearInterval(t); window.removeEventListener("resize", m); };
  }, []);
  // Cards always fit inside the stage: card width and spread come from the stage's real width.
  const cardW = mobile ? Math.min(230, Math.round((stageW || 330) * 0.66)) : 300;
  const spread = Math.max(0, (stageW || (mobile ? 330 : 520)) - cardW - (mobile ? 18 : 24));
  const xOf = (f: number) => Math.round(9 + f * spread);
  const dragged = useRef(false);
  return (
    <motion.div ref={stage} className="hero-stage" aria-label="Featured upcoming plans (swipe the top card)">
      <span className="doodle" style={{ left: -6, top: -6 }}>✨</span>
      <span className="doodle" style={{ right: 20, top: -10, animationDelay: "-2s" }}>🎉</span>
      {!ready && <div className="skeleton" style={{ position: "absolute", left: xOf(0.5), top: 30, width: cardW, height: 380 }} />}
      {picks.map((e, i) => {
        const p = STACK_POS[(i - turn % picks.length + picks.length) % picks.length];
        return (
          <motion.div key={e.id} className="stack-card" style={{ zIndex: p.z, width: cardW }}
            initial={{ opacity: 0, y: 80, rotate: 0 }}
            animate={{ x: xOf(p.x), y: p.y, rotate: p.rotate, scale: p.scale, opacity: p.opacity }}
            transition={{ type: "spring", stiffness: 120, damping: 18, mass: 0.9 }}
            whileHover={p.z === 3 ? { rotate: 0, scale: 1.03 } : undefined}
            drag={p.z === 3 ? "x" : false} dragSnapToOrigin dragElastic={0.6}
            onDragStart={() => { dragged.current = true; }}
            onDragEnd={(_, info) => { if (Math.abs(info.offset.x) > 50 || Math.abs(info.velocity.x) > 400) { setTurn((x) => x + 1); buzz(12); } setTimeout(() => { dragged.current = false; }, 50); }}
            whileDrag={{ scale: 1.05, rotate: 0, cursor: "grabbing" }}>
            <Link href={eventUrl(e)} style={{ display: "block" }} draggable={false} onClickCapture={(ev) => { if (dragged.current) { ev.preventDefault(); ev.stopPropagation(); } }}>
              <Poster e={e} />
              <div className="sc-body"><FitLine className="meta">{relDay(e.date, today)} · {e.time} · {e.area}</FitLine><FitLine as="h3">{e.title}</FitLine><FitLine className="meta by-line">{hostLine(e)}</FitLine></div>
            </Link>
          </motion.div>
        );
      })}
      <svg className="stamp" viewBox="0 0 200 200" aria-hidden="true">
        <defs><path id="circ" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" /></defs>
        <circle cx="100" cy="100" r="98" fill="#FFC93C" stroke="#16122B" strokeWidth="3" />
        <text fontWeight="800" fontSize="21" letterSpacing="3" fill="#16122B" style={{ fontFamily: "var(--display)" }}><textPath href="#circ">COME SOLO ✦ MAKE FRIENDS ✦ EVERY DAY ✦</textPath></text>
      </svg>
      <span className="stamp-core">👋</span>
      <span className="stack-hint" aria-hidden="true">← swipe →</span>
    </motion.div>
  );
}

export function HeroCount() {
  const { ready, upcoming, inCity, city } = useApp();
  const n = upcoming.filter(inCity).length;
  const where = ready ? cityName(city) : CONFIG.cities[CONFIG.defaultCity]?.name ?? "your city";
  return <span className="tag" style={{ marginBottom: 18, background: "var(--mint)" }}>● {ready ? `${n} upcoming event dates` : "Find meetups"} in {where}</span>;
}

const FACE_COLORS = ["#9A5B40", "#5E6B3B", "#B9774F", "#7D887B", "#8E6150"];
export function Faces() {
  const { city } = useApp();
  const { data: hosts } = usePublicHosts(city, 10);
  if (!hosts.length) return null;
  return (
    <div className="faces">
      {hosts.slice(0, 5).map((h, i) => (
        <motion.span key={h.id} title={h.name} style={{ background: FACE_COLORS[i % FACE_COLORS.length], position: "relative", overflow: "hidden" }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.08, type: "spring", stiffness: 400, damping: 14 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {h.photo_url ? <img src={h.photo_url} alt={h.name} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : h.name[0]}
        </motion.span>
      ))}
    </div>
  );
}

/* ---------- the purple strip under the hero: one violet band, tilted 6°, upcoming plans scrolling by ----------
   Two identical groups, each wider than any screen, move left by exactly one group: the loop never shows a gap. */
export function Strip() {
  const { upcoming, inCity } = useApp();
  const items = [...new Set(upcoming.filter(inCity).slice(0, 30).map((e) => `${e.emoji} ${e.title.split(" · ")[0]}`))].slice(0, 12);
  const list = items.length ? items : ["🍝 Introverts' Dinner", "🎲 Board Games & Chai", "🌄 Sunrise Trek", "🧠 Quiz Night", "🎤 Open Mic"];
  const group: string[] = []; while (group.length < 14) group.push(...list);
  return (
    <div className="strip-wrap" aria-hidden="true">
      <div className="strip">
        <div className="strip-track" style={{ ["--strip-dur" as string]: `${group.length * 4.5}s` }}>
          {[0, 1].map((g) => <div key={g} className="strip-group">{group.map((t, i) => <span key={i}>{t}</span>)}</div>)}
        </div>
      </div>
    </div>
  );
}

/* ---------- price dropdown ---------- */
function PriceDrop({ value, onChange, counts, ready }: { value: string; onChange: (v: string) => void; counts: Record<string, number>; ready: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const cur = PRICE_BANDS.find(([v]) => v === value)!;
  return (
    <div className="pdrop" ref={ref}>
      <button type="button" className={`pdrop-btn ${value !== "all" ? "set" : ""}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen((o) => !o); buzz(); }}>
        💸 <span>{value === "all" ? "Price" : cur[1]}</span><motion.i animate={{ rotate: open ? 180 : 0 }}>▾</motion.i>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul className="pdrop-menu" role="listbox" initial={{ opacity: 0, y: -8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.97 }} transition={{ duration: 0.16 }}>
            {PRICE_BANDS.map(([v, l], i) => (
              <motion.li key={v} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.035 }}>
                <button type="button" role="option" aria-selected={value === v} className={value === v ? "on" : ""} onClick={() => { onChange(v); setOpen(false); buzz(); }}>
                  <span>{v === "all" ? "Any price" : l}</span>{ready && <i>{counts[v]}</i>}{value === v && <b>✓</b>}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- map view: plans grouped by area ---------- */
export function PlansMap({ list }: { list: MeetEvent[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const groups = new Map<string, MeetEvent[]>();
  list.forEach((e) => { const k = `${e.city}|${e.area}`; groups.set(k, [...(groups.get(k) ?? []), e]); });
  const all = [...groups.entries()].map(([id, es]) => ({ id, ...areaPoint(es[0].area, es[0].city), label: es[0].area, count: es.length, es }));
  const center = cityCenterFor(list[0]?.city);
  // Never invent coordinates for an unknown area. Keep every area selectable below the map.
  const near = all.filter(p => p.exact && center && kmBetween([p.lat, p.lon], center) < 30);
  const mapped = near.reduce((n,p) => n+p.count,0);
  // Aliases of the same locality share one marker, but every original area remains selectable.
  const clusters = new Map<string, typeof all[number]>();
  for (const p of near) {
    const id = `map:${p.lat}:${p.lon}`;
    const existing = clusters.get(id);
    if (existing) {
      existing.es.push(...p.es);
      existing.count += p.count;
    } else clusters.set(id, { ...p, id, label: p.areaName ?? p.label, es: [...p.es] });
  }
  const mapAreas = [...clusters.values()];
  const picked = all.find(p => p.id === sel) ?? mapAreas.find(p => p.id === sel);
  const pins = mapAreas.map(p => ({ ...p, label: `${p.label}: ${p.count} dates` }));
  const mapCenter: [number, number] | null = pins.length === 1 ? [pins[0].lat, pins[0].lon] : center;
  return (
    <motion.div className="pmap" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      {mapCenter && pins.length ? <AreaMap center={mapCenter} pins={pins} fit height={380} onPin={p => { setSel(p.id); buzz(); }} selected={sel} /> : <div className="empty">Area coordinates aren't available for these plans. Choose an area below.</div>}
      <p className="fine" style={{ marginTop: 8 }}>{mapped} of {list.length} dates mapped. Approximate areas only. All dates, including unmapped areas and trips, are available below.</p>
      <div role="group" aria-label="Event areas" style={{display:"flex", flexWrap:"wrap", gap:8, margin:"12px 0"}}>
        {all.map(p => <button key={p.id} type="button" className={`btn btn-sm ${sel === p.id ? "btn-ink" : "btn-white"}`} aria-pressed={sel === p.id} onClick={() => setSel(p.id)}>{p.label} ({p.count})</button>)}
      </div>
      {picked && <div className="pmap-list" key={picked.id}>
        <div className="group-head"><h3 style={{ fontSize: 20 }}>📍 {picked.label}</h3><span>{picked.count} date{picked.count !== 1 ? "s" : ""}</span></div>
        <div className="grid">{picked.es.map((e,i) => <EventCard key={e.id} e={e} index={i} />)}</div>
      </div>}
      {!picked && all.length > 0 && <p className="muted">Select an area to see its dates.</p>}
    </motion.div>
  );
}

/* ---------- explore: one swipeable row per time bucket ---------- */
export function ExplorePreview() {
  const { ready, upcoming, inCity, today, city } = useApp();
  const { data: hostCount } = useHostCount(city);
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [price, setPrice] = useState("all");
  const [view, setView] = useState<"list" | "map">("list");
  const [when, setWhen] = useState("all");
  const td0 = today.getDay(), sat0 = (6 - td0 + 7) % 7, sun0 = td0 === 0 ? 0 : 7 - td0;
  const whenOk = (e: MeetEvent) => ({ all: true, today: e.day === 0, tomorrow: e.day === 1, weekend: (e.day === sat0 || e.day === sun0) && e.day <= 6,
    week: e.day <= 6, next: e.day > 6 && e.day <= 13 } as Record<string, boolean>)[when];
  const base = upcoming.filter(inCity).filter((e) => whenOk(e) && (cat === "all" || e.cat === cat) && (!q || `${e.title} ${e.area} ${hostNames(e)}`.toLowerCase().includes(q)));
  const list = base.filter((e) => priceOk(e, price));
  const td = today.getDay(), satOff = (6 - td + 7) % 7, sunOff = td === 0 ? 0 : 7 - td;
  const weekend = (e: MeetEvent) => (e.day === satOff || e.day === sunOff) && e.day <= 6;
  const buckets = [
    { t: "This weekend", em: "🔥", w: "weekend", f: weekend },
    { t: "This week", em: "📅", w: "week", f: (e: MeetEvent) => e.day <= 6 && !weekend(e) },
    { t: "Next week", em: "👀", w: "next", f: (e: MeetEvent) => e.day > 6 && e.day <= 13 },
  ];
  const fmt = (d: Date) => `${d.getDate()} ${MON[d.getMonth()]}`;
  return (
    <section className="wrap sec" id="explore">
      <div className="sec-head">
        <div>
          <span className="eyebrow">What&apos;s on</span>
          <h2 className="h2"><Wavy text="Find your" /> <span className="serif" style={{ color: "var(--violet)" }}><Wavy text="next" /></span> <Wavy text="meetup" /></h2>
          <p>{ready ? `${hostCount} verified hosts in and around ${cityName(city)}.` : "Hosted plans every day."}</p>
        </div>
        <div className="toolbar">
          <label className="search"><span>🔍</span><input type="search" placeholder="Search dinners, treks, quiz…" aria-label="Search meetups" onChange={(e) => setQ(e.target.value.trim().toLowerCase())} /></label>
        </div>
      </div>
      <Chips value={cat} onChange={setCat} />
      <div className="ex-bar">
        <select className="select" value={when} aria-label="When" onChange={(e) => setWhen(e.target.value)}>
          <option value="all">All dates</option><option value="today">Today</option><option value="tomorrow">Tomorrow</option>
          <option value="weekend">This weekend</option><option value="week">This week</option><option value="next">Next week</option>
        </select>
        <PriceDrop value={price} onChange={setPrice} counts={Object.fromEntries(PRICE_BANDS.map(([v]) => [v, base.filter((e) => priceOk(e, v)).length]))} ready={ready} />
        <div className="seg" role="tablist" aria-label="View">
          {(["list", "map"] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => { setView(v); buzz(); }}>
              {view === v && <motion.span layoutId="view-on" className="seg-bg" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
              <span>{v === "list" ? "☰ List" : "🗺️ Map"}</span>
            </button>
          ))}
        </div>
      </div>
      {view === "map" && ready ? <PlansMap list={list} /> : null}
      {view === "map" ? null : !ready ? (
        <div className="grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" />)}</div>
      ) : (
        <AnimatePresence mode="popLayout">
          {buckets.map((b) => {
            const items = list.filter(b.f); if (!items.length) return null;
            const more = `/events/?when=${b.w}${cat !== "all" ? `&cat=${cat}` : ""}${price !== "all" ? `&price=${price}` : ""}`;
            return (
              <motion.div key={b.t + cat + q + price} className="group" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="group-head"><h3>{b.em} {b.t}</h3><span>{fmt(items[0].date)}{items.length > 1 ? " – " + fmt(items[items.length - 1].date) : ""} · <Link href={more} style={{ textDecoration: "underline" }}>{items.length} plans</Link></span></div>
                <div className="grid">{items.slice(0, 4).map((e, i) => <EventCard key={e.id} e={e} index={i} />)}</div>
                {items.length > 4 && <div className="more-row"><Link className="btn btn-white btn-sm" href={more}>See all {items.length} plans →</Link></div>}
              </motion.div>
            );
          })}
          {!list.length && <Empty key="empty" title="Nothing matches that.">Try another category or search.</Empty>}
        </AnimatePresence>
      )}
      {ready && <div className="more-row"><Link className="btn btn-white" href="/events/">See every plan, day by day →</Link></div>}
    </section>
  );
}

export function Hosts() {
  const { hosts: hostPaths } = usePublicContentPaths();
  const { city } = useApp();
  const { data: list, loaded } = usePublicHosts(city, 10);
  if (!loaded) return <div className="skeleton" style={{ minHeight: 220, opacity: 0.25 }} />;
  if (!list.length) return <div className="hosts-empty"><b>Our first {cityName(city)} hosts are joining now.</b><NotHost><span>Love bringing people together? You could be one of them.</span></NotHost></div>;
  return (
    <Gallery label="Hosts" className="on-dark">
      {list.map((h, i) => (
        <motion.div key={h.id} className="host-gallery-item" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
          transition={{ delay: Math.min(i, 5) * 0.07, duration: 0.5, ease }} whileHover={{ y: -6, rotate: -2 }}>
          <Link href={hostPaths[h.id] ?? `/host-profile/?id=${h.id}`} className="host" aria-label={`${h.name}, see profile`}>
            <HostPhoto h={h} i={i} />
            <b>{h.name}<span className="verified">✓</span></b>
            {h.bio?.trim() && <small className="host-intro-note">{h.bio}</small>}
            <small>{h.reviews ? `★ ${Number(h.avg_rating).toFixed(1)} · ${h.reviews} review${h.reviews > 1 ? "s" : ""}` : h.events ? `${h.events} plan${h.events > 1 ? "s" : ""} hosted` : "New host"}</small>
          </Link>
        </motion.div>
      ))}
    </Gallery>
  );
}

export function HostPhoto({ h, i = 0, className = "av" }: { h: Pick<PublicHost, "name" | "photo_url">; i?: number; className?: string }) {
  return (
    <div className={className} style={{ background: FACE_COLORS[i % FACE_COLORS.length], position: "relative", overflow: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {h.photo_url ? <img src={h.photo_url} alt={h.name} loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : h.name[0]}
    </div>
  );
}

export function Wall() {
  const rots = [-2, 1.5, -1, 2.2, -1.6, 0.8];
  const { city, byId } = useApp();
  const { data: reviews, loaded } = useFeaturedReviews(city);
  if (!loaded) return <div className="skeleton" style={{ minHeight: 200, opacity: 0.4 }} />;
  if (!reviews.length) return <div className="reviews-empty"><span aria-hidden="true">💬</span><b>Real reviews land here every week.</b><p>Only guests who were checked in at a meetup can rate it, so every word here is from someone who was there.</p></div>;
  return (
    <Gallery label="Reviews" auto={4200}>
      {reviews.map((r, i) => {
        const title = r.event_title ?? byId(r.plan_ref)?.title.split(" · ")[0] ?? "a minglos plan";
        return (
          <motion.figure key={r.first_name + r.created_at} className={`quote c${i % 6}`}
            initial={{ opacity: 0, y: 30, rotate: 0 }} whileInView={{ opacity: 1, y: 0, rotate: rots[i % rots.length] }}
            viewport={{ once: true }} transition={{ duration: 0.6, ease, delay: Math.min(i, 3) * 0.08 }}
            whileHover={{ rotate: 0, scale: 1.02 }}>
            <div className="who"><span className="av">{(r.first_name || "?")[0]}</span>{r.first_name}{r.this_week && <small className="wk">this week</small>}</div>
            <span className="tag">{title}</span>
            <h4 aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}<span style={{ opacity: 0.25 }}>{"★".repeat(5 - r.rating)}</span></h4>
            <p>“{r.comment}”</p>
          </motion.figure>
        );
      })}
    </Gallery>
  );
}

/* ---------- real photos from past meetups ---------- */
export function Moments({ head }: { head?: React.ReactNode }) {
  const photos = useMemo(() => momentPhotos(12), []);
  // a simple strip you swipe right to left yourself; the page scrolls normally (no pinning while scrolling down)
  return <>{head}<PhotoStrip photos={photos} label="Photos from past meetups" /></>;
}

export function Stats() {
  const { upcoming, inCity, city } = useApp();
  const { data: hostCount } = useHostCount(city);
  const evs = upcoming.filter(inCity);
  const real = evs.filter((e) => isReal(e) && e.day < 28).length;
  const cats = new Set(evs.map((e) => e.cat)).size;
  // Display only actual counts.
  const rows: [number, string, string][] = [
    [real, "", "plans in the next 4 weeks"],
    [hostCount, "", "verified hosts"],
    [cats, "", "kinds of plans"],
  ];
  return (
    <div className="stats">
      {rows.map(([n, suf, l]) => (
        <Reveal key={l} className="stat"><b><CountUp to={n} suffix={suf} /></b><span>{l}</span></Reveal>
      ))}
    </div>
  );
}

/* ---------- how it works, as swipeable cards ---------- */
export function Steps({ items }: { items: string[][] }) {
  return (
    <Gallery label="How it works">
      {items.map(([n, t, d], i) => (
        <Reveal key={n} delay={i * 0.1} className="step"><span className="num">{n}</span><h3>{t}</h3><p>{d}</p></Reveal>
      ))}
    </Gallery>
  );
}

/* =========================================================
   2026 homepage (Linen & Sage): swap hero, a dealt hand of plans, moods, the group chat
   Everything below reads the same live data as the rest of the site (no sample plans).
   ========================================================= */

/** Event cover art: its selected image, else the illustrated cover for its event type. */
const coverOf = (e: MeetEvent) => runningCover(e) || e.image || typeImages(e.eventType)[0] || null;
const short = (t: string) => t.split(" · ")[0];

/** The everyday habit each kind of plan replaces (only kinds that have a live plan are shown). */
const SWAP_FROM: Record<string, string> = {
  food: "eating alone", sports: "sunday scaries", games: "doomscrolling", night: "netflix again", outing: "the same weekend",
  art: "staring at screens", film: "watching alone", trips: "the same four walls", chai: "wfh blues", tech: "another zoom call",
  bhakti: "a quiet evening", fitness: "snoozing the alarm", music: "singing in the shower", dance: "sitting it out", other: "the usual",
};
/** Mood rows: [before the photo, after the photo] per kind of plan. */
const MOOD: Record<string, [string, string]> = {
  food: ["Eat", "like a local"], sports: ["Sweat", "it out together"], games: ["Bluff", "your way to friends"], night: ["Stay out", "past midnight"],
  outing: ["Explore", "your own city"], art: ["Make", "something messy"], film: ["Watch", "with strangers"], trips: ["Escape", "for the weekend"],
  chai: ["Chai", "and long chats"], tech: ["Unplug", "with fellow techies"], bhakti: ["Sing", "together"], fitness: ["Stretch", "before sunrise"],
  music: ["Sing it", "badly"], dance: ["Dance", "like nobody's watching"], other: ["Try", "something new"],
};

const Arrow = ({ up = false }: { up?: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {up ? <><path d="M7 17 17 7" /><path d="M8 7h9v9" /></> : <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>}
  </svg>
);

function useCityPlans() {
  const { ready, upcoming, inCity, today } = useApp();
  const list = useMemo(() => upcoming.filter(inCity), [upcoming, inCity]);
  return { ready, list, today };
}

function nextBookableDates(events: MeetEvent[], counts: ReadonlyMap<string, PlanCount>, now: number) {
  const soon = events.filter((event) => bookingState(event, now) === "open")
    .sort((a, b) => startsAt(a).getTime() - startsAt(b).getTime());
  const hasRoom = (event: MeetEvent) => !isSoldOut(event, counts);
  const seen = new Set<string>();
  return [...soon.filter(hasRoom), ...soon.filter((event) => !hasRoom(event))].filter((event) => {
    const key = eventSeriesKey(event);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isSoldOut(event: MeetEvent, counts: ReadonlyMap<string, PlanCount>) {
  const count = counts.get(event.id);
  return count ? count.approved_seats >= event.seats : event.left === 0;
}

/** One plan per kind, soonest first. */
function onePerKind(list: MeetEvent[], max: number) {
  const seen = new Set<string>(); const out: MeetEvent[] = [];
  for (const e of list) { if (!seen.has(e.cat) && SWAP_FROM[e.cat]) { seen.add(e.cat); out.push(e); } if (out.length === max) break; }
  return out;
}

/* ---------- home hero ---------- */
const SWAP_INTRO = [
  { from: "netflix again", to: "a table of new friends", href: "/events/" },
  { from: "doomscrolling", to: "board games and chai", href: "/events/?cat=games" },
];
const FIRST_SWAP_MS = 1000;
const FLIP_DURATION_MS = 280;
const SWAP_INTERVAL_MS = 3800;

// These are existing illustrated event-type covers, not published events or bookings.
const HERO_PREVIEWS = [
  "Boards & Chai", "Acoustic Jam", "Pottery & Chai", "Run & Coffee", "Street Food Walk",
  "Book Swap", "Cake Painting", "Heritage Walk", "Karaoke Chaos", "Supper Club",
].map(type => ({ type, image: typeImages(type)[0] })).filter(p => !!p.image);

function HangingHeroCards() {
  const { list, today } = useCityPlans();
  const { city, cities } = useApp();
  const now = useEventPhaseClock(list);
  const start = useRef<{x:number;y:number} | null>(null);
  const liveCity = city === "all" || cities.some(c => c.slug === city && c.is_live);
  // A city's selection stays stable for the day. Never make a sample/past/non-local plan bookable.
  const cards = useMemo(() => selectHeroCards(
    liveCity ? nextBookableDates(list, new Map(), now) : [], HERO_PREVIEWS,
    city + ":" + today.toISOString().slice(0, 10), e => e.id, p => p.type, e => e.eventType,
  ), [list, liveCity, now, city, today]);
  const hasLive = cards.some(card => card.kind === "event");
  return <div className="swap-art" aria-label="Featured meetup cards">
    <svg className="swap-string" viewBox="0 0 600 640" preserveAspectRatio="none" aria-hidden="true">
      <path d="M560 30C520 140 380 120 330 210S420 360 300 420 90 430 60 560" />
    </svg>
    {cards.map((card, index) => {
      if (card.kind === "soon") return <figure key={"soon-" + card.item.type} className={`pol pol-${index} pol-soon`} aria-label={`${card.item.type} · Coming soon`}>
        <div className="pol-preview-media"><img src={card.item.image} width={440} height={440} alt="" loading="eager" decoding="async" /><span className="pol-soon-label">Coming soon</span></div>
        <figcaption>{card.item.type}</figcaption>
      </figure>;
      const event = card.item;
      const image = coverOf(event);
      return <figure key={event.id} className={`pol pol-${index}`}>
        <Link className="pol-event-link" href={eventUrl(event)} aria-label={`Find ${event.title}`} onPointerDown={e => { start.current = {x:e.clientX,y:e.clientY}; }}
          onClick={e => { if (e.detail && start.current && Math.hypot(e.clientX-start.current.x,e.clientY-start.current.y)>12) e.preventDefault(); }}>
          {image ? <img src={image} width={440} height={440} alt="" loading="eager" decoding="async" /> : <span className="pol-preview-emoji" aria-hidden="true">{event.emoji}</span>}
          <span className="pol-quip">{event.area}</span>
        </Link>
        <figcaption>{event.title}</figcaption>
      </figure>;
    })}
    <span className="swap-sticker">{hasLive ? <>Hosted<br />meetups</> : <>New meetups<br />coming soon</>}</span>
  </div>;
}
export function SwapHero() {
  return <section className="swap-hero ux-v3-hero">
    <div className="wrap swap-grid">
      <div className="swap-text">
        <HeroCount />
        <div className={santaStyles.heading}>
          <h1 className="swap-h1">Come solo. <span className="swap-to">Meet your people.</span></h1>
          <HeroSanta />
        </div>
        <p className="hero-sub">Find small group meetups near you. Pick a date, request a seat, and meet people in real life.</p>
        <div className="hero-ctas"><Link className="btn btn-sun btn-arrow" href="/events/">Explore meetups <span className="btn-ic"><Arrow /></span></Link><a className="swap-link" href="#how">How it works <span aria-hidden="true">↓</span></a></div>
      </div>
      <HangingHeroCards />
    </div>
  </section>;
}
/* ---------- "Deal me in.": this week's plans as a swipeable 3D coverflow ---------- */
// place by signed distance from the centre card: side cards slide out, turn away and shrink
const deckSpacing = 0.58;
const deckTransition = { duration: 0.38, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] };
const flow = (off: number, cardWidth: number) => {
  const a = Math.abs(off);
  // Keep the stack position in pixels. Percentage x values fight Framer Motion's
  // pixel-based drag offset and make cards jump when the gesture is released.
  return { x: off * cardWidth * deckSpacing, rotateY: Math.max(-48, Math.min(48, -off * 34)), scale: 1 - Math.min(a, 3) * 0.11, opacity: a > 3 ? 0 : 1 - a * 0.12, z: 10 - a };
};
function useEventPhaseClock(events: MeetEvent[]) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      const next = events.flatMap((event) => [startsAt(event).getTime(), endsAt(event).getTime(), bookingClosesAt(event).getTime()])
        .filter((at) => at > current).sort((a, b) => a - b)[0];
      if (next) timer = window.setTimeout(schedule, Math.max(50, next - current + 80));
    };
    const onVisible = () => { if (!document.hidden) schedule(); };
    schedule(); document.addEventListener("visibilitychange", onVisible);
    return () => { if (timer) window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [events]);
  return now;
}
const CIRCULAR_DECK_QUERY = "(max-width: 600px), (hover: hover) and (pointer: fine)";
const isCircularDeck = () => window.matchMedia(CIRCULAR_DECK_QUERY).matches;
function subscribeCircularDeck(update: () => void) {
  const media = window.matchMedia(CIRCULAR_DECK_QUERY);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

const WHENS: [string, string][] = [["all", "All"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["weekend", "Weekend"]];
function PlanCarousel({ plans, controller, onChange, desktop = false }: {
  plans: MeetEvent[];
  controller: Ref<CarouselController>;
  onChange: (index: number) => void;
  desktop?: boolean;
}) {
  const router = useRouter();
  const sparse = plans.length < 5;
  return <CircularCarousel
    items={plans.map(plan => ({ src: coverOf(plan) ?? "", title: short(plan.title), subtitle: hasFreeBooking(plan) ? "FREE BOOKING" : undefined, fallback: plan.emoji }))}
    preset={sparse ? "orbit" : "cylinder"}
    intro="none"
    cardWidth={desktop ? 280 : 190}
    aspectRatio={0.8}
    gap={sparse ? 10 : 4}
    curve={0.72}
    tilt={sparse ? -8 : -5}
    autoplay="off"
    momentum={0.30}
    parallax={0}
    stretch={0}
    cornerRadius={16}
    fadeColor={desktop ? "#fbf7ee" : "#fdfdf7"}
    controllerRef={controller}
    ariaLabel="Upcoming plans"
    onChange={onChange}
    onItemClick={(_, index, centered) => {
      if (centered && plans[index]) router.push(eventUrl(plans[index]));
    }}
  />;
}

export function Deck() {
  const carousel = useRef<CarouselController>(null);
  const reduceMotion = useReducedMotion();
  const circularDeck = useSyncExternalStore(subscribeCircularDeck, isCircularDeck, () => false);
  const { catalogError, customLoaded } = useApp();
  const { ready, list, today } = useCityPlans();
  const [when, setWhen] = useState("all");
  const [front, setFront] = useState(0);
  const [deckPaused, setDeckPaused] = useState(false);
  const [deckHover, setDeckHover] = useState(false);
  const [deckFocus, setDeckFocus] = useState(false);
  const [deckVisible, setDeckVisible] = useState(false);
  const [cardWidth, setCardWidth] = useState(210);
  const fanRef = useRef<HTMLDivElement>(null);
  const offset = useMotionValue(0);
  const settling = useRef<ReturnType<typeof animate> | null>(null);
  const pointerStart = useRef<{ id: number; x: number; y: number; at: number; origin: number; horizontal: boolean } | null>(null);
  const suppressClickUntil = useRef(0);
  const settle = useCallback(() => {
    settling.current?.stop();
    if (reduceMotion) offset.set(0);
    else if (offset.get() !== 0) settling.current = animate(offset, 0, deckTransition);
  }, [offset, reduceMotion]);
  useEffect(() => () => settling.current?.stop(), []);
  const prevFront = useRef<number | null>(null);   // a card that wraps from one end to the other jumps instead of flying across
  const td = today.getDay(), sat = (6 - td + 7) % 7, sun = td === 0 ? 0 : 7 - td;
  const candidates = useMemo(() => list.filter((e) => e.day < 30), [list]);
  const phaseNow = useEventPhaseClock(candidates);
  const refs = useMemo(() => candidates.filter((e) => bookingState(e, phaseNow) === "open").map((e) => e.id), [candidates, phaseNow]);
  const counts = usePlanCounts(refs);
  const eligible = candidates.filter((e) => when === "all" || (when === "today" ? e.day === 0 : when === "tomorrow" ? e.day === 1 : (e.day === sat || e.day === sun) && e.day <= 6));
  const dates = nextBookableDates(eligible, counts, phaseNow);
  const diverse = (items: MeetEvent[]) => {
    const first = onePerKind(items, 7);
    return [...first, ...items.filter((e) => !first.includes(e))];
  };
  const hand = [...diverse(dates.filter((e) => !isSoldOut(e, counts))), ...diverse(dates.filter((e) => isSoldOut(e, counts)))].slice(0, 7);
  const handKey = hand.map((e) => e.id).join("|");
  const n = hand.length;
  const circular = circularDeck && n > 1;
  useEffect(() => { setFront(0); }, [when, handKey, circular]);
  useEffect(() => {
    const fan = fanRef.current;
    if (!fan || n < 2) return;
    let distance = 0;
    let direction = 0;
    let advanced = false;
    let origin = 0;
    let idle: ReturnType<typeof setTimeout>;
    function finishWheel() {
      if (!advanced && !pointerStart.current?.horizontal) settle();
      distance = 0;
      direction = 0;
      advanced = false;
    }
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || pointerStart.current) return;
      const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
      if (!dx || (!event.shiftKey && Math.abs(dx) <= Math.abs(event.deltaY))) return;
      if (event.cancelable) event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? cardWidth : 1;
      const sign = Math.sign(dx);
      if (sign !== direction) {
        origin = offset.get();
        distance = 0;
        advanced = false;
        direction = sign;
      }
      clearTimeout(idle);
      idle = setTimeout(finishWheel, 180);
      if (advanced) return;
      distance += dx * unit;
      if (Math.abs(distance) >= 38) {
        advanced = true; // absorb the momentum tail of the same trackpad swipe
        settle();
        setFront((index) => (index + sign + n) % n);
        buzz();
      } else if (!reduceMotion) {
        settling.current?.stop();
        offset.set(origin - distance * 0.8);
      }
    }
    fan.addEventListener("wheel", wheel, { passive: false });
    return () => {
      fan.removeEventListener("wheel", wheel);
      clearTimeout(idle);
      settling.current?.stop();
      pointerStart.current = null;
      offset.set(0);
    };
  }, [n, when, ready, customLoaded, catalogError, cardWidth, offset, reduceMotion, settle, circular]);
  useEffect(() => {
    const fan = fanRef.current;
    if (!fan || !n) return;
    const observer = new IntersectionObserver(([entry]) => setDeckVisible(entry.isIntersecting), { threshold: 0.5 });
    observer.observe(fan);
    return () => { observer.disconnect(); setDeckVisible(false); };
  }, [n, ready, customLoaded, circular]);
  useEffect(() => {
    if (circularDeck || reduceMotion || deckPaused || deckHover || deckFocus || !deckVisible || n < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !pointerStart.current) setFront((current) => (current + 1) % n);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [front, n, circularDeck, reduceMotion, deckPaused, deckHover, deckFocus, deckVisible]);
  useEffect(() => {
    const fan = fanRef.current;
    if (!fan || !n) return;
    const measure = () => {
      const card = fan.querySelector<HTMLElement>(".deck-card");
      if (card) setCardWidth((width) => Math.abs(width - card.offsetWidth) > 1 ? card.offsetWidth : width);
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(fan);
    const card = fan.querySelector<HTMLElement>(".deck-card");
    if (card) observer?.observe(card);
    window.addEventListener("resize", measure, { passive: true });
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [n, circular]);
  function go(delta: number) {
    if (n < 2) return;
    if (circular) carousel.current?.stepBy(delta);
    else setFront(index => (index + delta + n) % n);
    buzz();
  }
  function focusPlan(index: number) {
    if (circular) carousel.current?.focusIndex(index);
    else setFront(index);
    buzz();
  }
  const cur = n ? hand[front % n] : null;
  useEffect(() => { prevFront.current = n ? front % n : null; }, [front, n]);
  const offOf = (k: number, f: number) => { let o = k - f; if (o > n / 2) o -= n; if (o <= -n / 2) o += n; return o; };
  return (
    <section className="deck-sec" id="deck" onMouseEnter={() => setDeckHover(true)} onMouseLeave={() => setDeckHover(false)}
      onFocusCapture={() => setDeckFocus(true)} onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDeckFocus(false);
      }}>
      <div className="wrap">
        <div className="deck-head">
          <span className="eyebrow">This week&apos;s hand</span>
          <h2 className="h2">Upcoming <span className="serif">plans</span></h2>
        </div>
        <div className="deck-tabs" role="tablist" aria-label="When">
          {WHENS.map(([v, l]) => (
            <button key={v} type="button" role="tab" aria-selected={when === v} className={`pill ${when === v ? "on" : ""}`} onClick={() => { setWhen(v); buzz(); }}>{l}</button>
          ))}
        </div>

        {catalogError ? <div className="deck-empty" role="alert">Plans couldn’t load. <button className="pill" onClick={() => location.reload()}>Retry</button></div> : !ready || !customLoaded ? <div className="deck-fan"><div className="skeleton deck-skel" /></div> : !n ? (
          <div className="deck-empty"><Empty title={`Nothing ${when === "all" ? "coming up" : WHENS.find(([v]) => v === when)?.[1].toLowerCase()} yet.`}><Link href="/events/" style={{ textDecoration: "underline" }}>See every plan</Link></Empty></div>
        ) : (
          <>
            {circular ? <div className={`deck-fan deck-circular${n < 5 ? " deck-sparse" : ""}`}>
              <PlanCarousel key={`${when}:${handKey}`} plans={hand} controller={carousel} onChange={setFront} />
            </div> : <motion.div className="deck-fan" style={{ x: offset }} ref={fanRef} role="region" aria-roledescription="carousel" aria-label="Upcoming plans" onKeyDown={ev => {
              if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
                ev.preventDefault(); go(ev.key === "ArrowLeft" ? -1 : 1);
                requestAnimationFrame(() => fanRef.current?.querySelector<HTMLElement>(".front .deck-hit")?.focus({preventScroll:true}));
              }
            }} onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || n < 2) return;
              suppressClickUntil.current = 0;
              pointerStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), origin: 0, horizontal: false };
            }} onPointerMove={(event) => {
              const start = pointerStart.current;
              if (!start || start.id !== event.pointerId) return;
              const x = event.clientX - start.x;
              const y = event.clientY - start.y;
              if (!start.horizontal && Math.abs(x) > 8 && Math.abs(x) > Math.abs(y) * 1.15) {
                settling.current?.stop();
                start.origin = offset.get();
                start.horizontal = true;
                event.currentTarget.setPointerCapture(event.pointerId);
              }
              if (start.horizontal) {
                const step = cardWidth * deckSpacing;
                // Ease resistance in as the next card approaches the centre.
                const travel = step * Math.tanh(x / step);
                offset.set(Math.max(-step, Math.min(step, start.origin + travel)));
              }
            }} onPointerUp={(event) => {
              const start = pointerStart.current;
              if (!start || start.id !== event.pointerId) return;
              pointerStart.current = null;
              if (!start.horizontal) return;
              suppressClickUntil.current = performance.now() + 320;
              const travel = event.clientX - start.x;
              const speed = Math.abs(travel) / Math.max(1, performance.now() - start.at) * 1000;
              if (Math.abs(travel) >= Math.max(38, cardWidth * 0.22) || (Math.abs(travel) > 24 && speed > 360)) go(travel < 0 ? 1 : -1);
              settle();
            }} onPointerCancel={(event) => {
              if (pointerStart.current?.id !== event.pointerId) return;
              pointerStart.current = null;
              settle();
            }} onPointerLeave={() => {
              if (!pointerStart.current?.horizontal) pointerStart.current = null;
            }} onClickCapture={(event) => {
              if (event.detail && performance.now() < suppressClickUntil.current) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}>
              {hand.map((e, k) => {
                let off = k - (front % n); if (off > n / 2) off -= n; if (off <= -n / 2) off += n;
                const rel = off === 0 ? 0 : 1;
                const s = flow(off, cardWidth);
                const jump = prevFront.current !== null && Math.abs(offOf(k, prevFront.current) - off) > 1;
                const hide = n >= 4 && n % 2 === 0 && off === n / 2;
                const far = Math.abs(off) >= 2;
                const img = coverOf(e);
                const phase = eventPhase(e, phaseNow);
                return (
                  <motion.div key={e.id} className={`deck-card${rel === 0 ? " front" : ""}`}
                    style={{ zIndex: s.z }} aria-hidden={hide || undefined}
                    initial={reduceMotion ? false : { opacity: 0, y: 60, x: "0%" }}
                    animate={{ x: s.x, y: 0, rotateY: s.rotateY, scale: s.scale, opacity: hide ? 0 : s.opacity }}
                    transition={jump || reduceMotion ? { duration: 0 } : { type: "tween", ...deckTransition }}>
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="deck-img" src={img} alt="" draggable={false} loading="lazy" />
                    ) : <Poster e={e} badge={false} className="deck-img" />}
                    <span className="deck-shade" aria-hidden="true" />
                    <span className="deck-pip"><small>{DOW[e.date.getDay()].toUpperCase()}</small>{e.date.getDate()}</span>
                    {rel === 0 && <span className="deck-pip deck-pip-b" aria-hidden="true"><small>{DOW[e.date.getDay()].toUpperCase()}</small>{e.date.getDate()}</span>}
                    <span className={`deck-tag${phase === "live" ? " live" : phase === "ended" ? " ended" : hasFreeBooking(e) ? " free-deck-tag" : ""}`}>{phase === "live" ? "Live · booking closed" : phase === "ended" ? "Ended" : hasFreeBooking(e) ? "FREE BOOKING" : e.day === 0 ? "Today" : e.day === 1 ? "Tomorrow" : priceShort(e)}</span>
                    {rel !== 0 && <b className="deck-title">{short(e.title)}</b>}
                    {rel === 0
                      ? <Link className="deck-hit" href={eventUrl(e)} draggable={false} aria-label={`${e.title}, ${relDay(e.date, today)} ${e.time}`} />
                      : <button className="deck-hit" type="button" tabIndex={far || hide ? -1 : undefined} aria-label={`Show ${short(e.title)}`} onClick={() => { setFront(k); buzz(); }} />}
                  </motion.div>
                );
              })}
            </motion.div>}
            {n > 1 && <div className="deck-navigation" aria-label="Carousel controls">
              <div className="flow-dots" aria-label="Plans">{hand.map((e, k) => <button key={e.id} type="button"
                aria-label={`Plan ${k + 1}: ${short(e.title)}`} aria-current={k === front % n || undefined}
                className={k === front % n ? "on" : ""} onClick={() => focusPlan(k)} />)}</div>
              {!circularDeck && !reduceMotion && <button className="pill" type="button" aria-label={deckPaused ? "Play plan carousel" : "Pause plan carousel"}
                onClick={() => setDeckPaused((paused) => !paused)}>{deckPaused ? "▶" : "Ⅱ"}</button>}
            </div>}
            {cur && (
              <AnimatePresence mode="wait">
                <motion.div key={cur.id} className="deck-info" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
                  <h3 className="event-card-line" title={cur.title}>{cur.title}</h3>
                  <p className="event-card-line" title={cur.area}>{cur.area || cityName(cur.city)}{circular && ` · ${hasFreeBooking(cur) ? "FREE BOOKING" : priceShort(cur)}`}</p>
                  <p>{relDay(cur.date, today)}, {cur.time} · {hostLine(cur)}</p>
                  <LandingSeatCount event={cur} counts={counts} />
                </motion.div>
              </AnimatePresence>
            )}
            <div className="deck-position" aria-live="polite" aria-atomic="true"><span className="sr">{cur?.title} </span>{front % n + 1} / {n}</div>
            <div className="deck-nav">
              <button type="button" className="deck-arrow" aria-label="Previous plan" disabled={n < 2} onClick={() => go(-1)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></svg></button>
              {cur && <Link className={`btn ${isSoldOut(cur, counts) ? "btn-white" : "btn-pink"}`} href={eventUrl(cur)}>
                {isSoldOut(cur, counts) ? "Join the waitlist" : hasFreeBooking(cur) ? "Request a free seat" : "Request a seat"}
              </Link>}
              <button type="button" className="deck-arrow" aria-label="Next plan" disabled={n < 2} onClick={() => go(1)}><Arrow /></button>
            </div>
            {cur && candidates.some((e) => e.id !== cur.id && eventSeriesKey(e) === eventSeriesKey(cur) && bookingState(e, phaseNow) === "open") &&
              <Link className="deck-more-dates" href={eventUrl(cur) + "#more-dates-heading"}>More dates for {short(cur.title)}</Link>}
            <div className="more-row"><Link className="btn btn-white" href="/events/">See all upcoming plans</Link></div>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- moods: big editorial lines, one per kind of plan that is on now ---------- */
export function Moods() {
  const { ready, list } = useCityPlans();
  const rows = useMemo(() => {
    const by = new Map<string, MeetEvent[]>();
    for (const e of list) if (MOOD[e.cat]) by.set(e.cat, [...(by.get(e.cat) ?? []), e]);
    return [...by.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 5);
  }, [list]);
  if (!ready || !rows.length) return null;
  return (
    <section className="wrap moods" id="moods">
      <div className="moods-head">
        <h2 className="h2">What are you <span className="serif">in the mood for?</span></h2>
        <p>Pick a feeling, not a calendar slot. We have a table for it.</p>
      </div>
      {rows.map(([cat, evs], k) => {
        const pic = evs.map(coverOf).find(Boolean);
        const names = [...new Set(evs.map((e) => short(e.title)))].slice(0, 3).join(" · ");
        const [a, b] = MOOD[cat];
        return (
          <Reveal key={cat} delay={k * 0.06}>
            <Link className="mood-row" href={`/events/?cat=${cat}`}>
              <span className="mood-line">{a}{" "}{pic && <span className="mood-pic">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={pic} alt="" loading="lazy" /></span>}{" "}{b}</span>
              <span className="mood-meta"><span>{names}</span><span className="mood-go"><Arrow up /></span></span>
            </Link>
          </Reveal>
        );
      })}
    </section>
  );
}

/* ---------- "Come alone. Leave with a group chat.": real reviews as chat bubbles ---------- */
export function GroupChat() {
  const { city, byId } = useApp();
  const { data: reviews, loaded } = useFeaturedReviews(city);
  const photo = useMemo(() => momentPhotos(24).filter((p) => p.caption)[4] ?? null, []);
  return (
    <section className="chat-sec">
      <div className="wrap chat-grid">
        <div>
          <span className="eyebrow">The real souvenir</span>
          <h2 className="chat-h">Come alone.<span className="serif">Leave with a group chat.</span></h2>
          <p className="chat-p">Tables are small on purpose. By the end of the night you have names, inside jokes and a chat that keeps going.</p>
        </div>
        <div className="chat-art">
          {photo && (
            <motion.figure className="pol chat-pol" initial={{ opacity: 0, rotate: 0, y: 30 }} whileInView={{ opacity: 1, rotate: -10, y: 0 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 110, damping: 15 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.src} alt={`From a ${photo.caption} meetup`} loading="lazy" />
              <figcaption>{photo.caption?.toLowerCase()}</figcaption>
            </motion.figure>
          )}
          <Reveal className="chat-card">
            <div className="chat-top"><b>Straight from the tables</b><small>{loaded && reviews.length ? `${reviews.length} real reviews` : "Real reviews only"}</small></div>
            <div className="chat-body">
              {!loaded ? <div className="skeleton" style={{ minHeight: 160, opacity: 0.4 }} /> : !reviews.length ? (
                <div className="bubble"><b>minglos</b>Real reviews land here every week. Only guests who were checked in at a meetup can rate it, so every word here is from someone who was there.</div>
              ) : reviews.slice(0, 4).map((r, k) => {
                const title = r.event_title ?? byId(r.plan_ref)?.title.split(" · ")[0] ?? "a minglos plan";
                return (
                  <motion.div key={r.first_name + r.created_at} className="bubble" initial={{ opacity: 0, y: 12, scale: 0.96 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true }} transition={{ delay: 0.15 + k * 0.18 }}>
                    <b>{r.first_name}<small aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}</small></b>
                    “{r.comment}”
                    <i>{title}</i>
                  </motion.div>
                );
              })}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ---------- how it works: three kite-shaped steps on one string ---------- */
export function HowItWorks({ items }: { items: string[][] }) {
  return (
    <div className="how-steps">
      {items.map(([n, t, d], i) => (
        <Reveal key={n} delay={i * 0.08} className="how-step">
          <div className="how-step-head"><span className={`how-kite k${i}`}>{n}</span><div><h3>{t}</h3><p>{d}</p></div></div>
          <span className="how-arrow" aria-hidden="true">↗</span>
        </Reveal>
      ))}
    </div>
  );
}

/** A real meetup photo for the host band. */
export function HostBandPhoto() {
  const { list } = useCityPlans();
  const photo = list.find((e) => e.image && /host|dinner|supper|table/i.test(e.title))?.image
    ?? list.find((e) => e.image)?.image
    ?? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/Supper%20Club/IMG_1874.jpg`;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photo} alt="A minglos host welcoming guests around the table" loading="lazy" decoding="async" />;
}

/* =========================================================
   Round 2 (premium layout): search sheet, reviews with photo stacks, price rows, trip banner, past plans
   ========================================================= */

/* ---------- search + kinds of plans: sticks under the header while you scroll ---------- */
const QUICK_CATS = ["food", "games", "sports", "night", "outing", "trips", "art", "music"];
export function PlanSearch() {
  const { list: cityPlans } = useCityPlans();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const list = cityPlans.filter(e => isExploreEvent(e, now));
  const router = useRouter();
  const [q, setQ] = useState("");
  const counts = useMemo(() => { const m: Record<string, number> = {}; for (const e of list) m[e.cat] = (m[e.cat] ?? 0) + 1; return m; }, [list]);
  const cats = QUICK_CATS.filter((c) => counts[c]);
  return (
    <>
      <div className="plan-search">
        <div className="wrap">
          <form className="srch-bar" role="search" onSubmit={(ev) => { ev.preventDefault(); const t = q.trim(); router.push(t ? `/events/?q=${encodeURIComponent(t)}` : "/events/"); }}>
            <svg className="ps-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <label className="sr" htmlFor="ps-q">Search plans</label>
            <input id="ps-q" type="search" placeholder="Search plans" value={q} onChange={(ev) => setQ(ev.target.value)} enterKeyHint="search" />
            {q && <button type="button" className="clear-query" aria-label="Clear search" onClick={() => { setQ(""); document.getElementById("ps-q")?.focus(); }}>×</button>}
            <button type="submit" className="btn btn-sun btn-sm">Search</button>
            <Link href="/saved/" className="ps-btn" aria-label="Saved plans"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg></Link>
          </form>
        </div>
      </div>
        {cats.length > 0 && (
        <div className="wrap ps-cats-wrap">
            <nav className="ps-cats" aria-label="Kinds of plans">
              <Link href="/events/" className="ps-cat on">All <small>{list.length}</small></Link>
              {cats.map((c) => <Link key={c} href={`/events/?cat=${c}`} className="ps-cat">{CAT_LABEL[c] ?? c} <small>{counts[c]}</small></Link>)}
            </nav>
        </div>
      )}
    </>
  );
}
const CAT_LABEL: Record<string, string> = { food: "Food & cafés", games: "Games & talk", sports: "Sports", night: "Nightlife", outing: "City outings", trips: "Trips", art: "Art", music: "Music" };

/* Desktop-only landing discovery. Mobile/tablet retain the original search and deck. */
const LAPTOP_QUERY = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";
function subscribeLaptop(callback: () => void) {
  const media = window.matchMedia(LAPTOP_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const laptopSnapshot = () => window.matchMedia(LAPTOP_QUERY).matches;
const serverLaptopSnapshot = () => false;
export function useLaptopLanding() {
  return useSyncExternalStore(subscribeLaptop, laptopSnapshot, serverLaptopSnapshot);
}

export function LandingDiscovery() {
  const laptop = useLaptopLanding();
  return laptop ? <DesktopDiscovery /> : <>
    <div className="laptop-discovery-placeholder wrap" aria-hidden="true">
      <div className="skeleton laptop-search-skeleton" />
      <div className="laptop-event-grid">{[0, 1, 2].map(i => <div className="skeleton laptop-event-skeleton" key={i} />)}</div>
    </div>
    <PlanSearch /><Deck />
  </>;
}

function DesktopDiscovery() {
  const { ready, list, today } = useCityPlans();
  const { catalogError, customLoaded, city } = useApp();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState("all");
  const [category, setCategory] = useState("all");
  const now = useEventPhaseClock(list);
  const refs = useMemo(() => list.filter(e => bookingState(e, now) === "open").map(e => e.id), [list, now]);
  const counts = usePlanCounts(refs);
  const dates = list.filter(e => bookingState(e, now) === "open");
  const categories = (CATEGORIES as { id: string; label: string; icon: string }[]).filter(c => c.id !== "all" && dates.some(e => e.cat === c.id));
  const filtered = filterLandingEvents(dates, today, now, query, category, when);
  const cards = nextBookableDates(filtered, counts, now).slice(0, 7);
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (when !== "all") params.set("when", when);
  if (category !== "all") params.set("cat", category);
  params.set("booking", "open");
  const allHref = "/events/?" + params.toString();
  const reset = () => { setQuery(""); setWhen("all"); setCategory("all"); };
  return <section className="wrap laptop-discovery" id="deck" aria-labelledby="laptop-upcoming">
    <div className="laptop-search-panel">
      <form className="laptop-search-form" role="search" onSubmit={ev => { ev.preventDefault(); router.push(allHref); }}>
        <label className="laptop-search-field">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <span className="sr">Search meetups</span>
          <input type="search" placeholder="Search meetups, activities or areas" value={query} onChange={ev => setQuery(ev.target.value)} />
        </label>
        <label className="laptop-date"><span className="sr">Select date</span><select value={when} onChange={ev => setWhen(ev.target.value)}>
          <option value="all">All dates</option><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="weekend">This weekend</option><option value="week">This week</option><option value="next">Next week</option>
        </select></label>
        <button className="btn btn-sun btn-sm" type="submit">Search <Arrow /></button>
        <Link className="laptop-saved" href="/saved/" aria-label="Saved plans"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg></Link>
      </form>
      <div className="laptop-filters" role="group" aria-label="Meetup categories" style={{ "--filter-columns": Math.ceil((categories.length + 2) / Math.ceil((categories.length + 2) / 6)) } as CSSProperties}>
        <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>All meetups</button>
        <Link className="free-quick-filter" href={"/events/?price=free&booking=open"}>Free booking</Link>
        {categories.map(c => <button type="button" key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.label}</button>)}
      </div>
    </div>
    <div className="laptop-section-heading"><h2 id="laptop-upcoming">Deal me in</h2><Link href={allHref}>View all meetups <Arrow /></Link></div>
    {catalogError ? <div className="laptop-empty" role="alert">Meetups couldn’t load. <button className="btn btn-white btn-sm" onClick={() => location.reload()}>Retry</button></div>
      : !ready || !customLoaded ? <div className="laptop-event-grid" role="status" aria-label="Loading meetups">{[0,1,2].map(i => <div key={i} className="skeleton laptop-event-skeleton" />)}</div>
      : cards.length ? <DesktopPlanCarousel
        key={JSON.stringify([city, query.trim(), when, category, cards.map(card => card.id)])}
        plans={cards} today={today} city={city} counts={counts}
      /> : <div className="laptop-empty"><b>No upcoming meetups match your filters.</b><button type="button" className="btn btn-white btn-sm" onClick={reset}>Clear filters</button></div>}
  </section>;
}

function LandingSeatCount({ event, counts }: { event: MeetEvent; counts: ReadonlyMap<string, PlanCount> }) {
  const confirmed = counts.get(event.id)?.approved_seats;
  const remaining = confirmed === undefined ? undefined : Math.max(0, event.seats - confirmed);
  return <p className="landing-seat-count" aria-live="polite">{confirmed === undefined ? "Checking seat availability…" : <><b>{confirmed} booked</b><span aria-hidden="true">·</span><b>{remaining} seats left</b><span>of {event.seats} total</span></>}</p>;
}

function DesktopPlanCarousel({ plans, today, city, counts }: {
  plans: MeetEvent[];
  today: Date;
  city: string;
  counts: ReadonlyMap<string, PlanCount>;
}) {
  const carousel = useRef<CarouselController>(null);
  const [front, setFront] = useState(0);
  const event = plans[front] ?? plans[0];
  const eventCity = cityName(event.city);
  const place = city === "all" && event.area && event.area !== eventCity ? `${event.area} · ${eventCity}` : event.area || eventCity;
  const action = isSoldOut(event, counts) ? "Join waitlist" : hasFreeBooking(event) ? "Request a free seat" : "View details";

  return <div className="laptop-plan-carousel">
    {plans.length > 1 ? <>
      <div className="laptop-plan-ring">
        <PlanCarousel plans={plans} controller={carousel} onChange={setFront} desktop />
      </div>
      <div className="flow-dots" aria-label="Plans">
        {plans.map((plan, index) => <button key={plan.id} type="button" aria-label={`Plan ${index + 1}: ${short(plan.title)}`}
          className={index === front ? "on" : ""} aria-current={index === front || undefined}
          onClick={() => carousel.current?.focusIndex(index)} />)}
      </div>
    </> : <Link href={eventUrl(event)} className="laptop-event-image" aria-label={event.title}><Poster e={event} badge={false} freeBooking={hasFreeBooking(event)} /></Link>}
    <div className="laptop-event-body">
      <h3 className="event-card-line" title={event.title}>{event.title}</h3>
      <p className="event-card-line" title={place}>{place}</p>
      <p>{relDay(event.date, today)} · {event.time} · {hostLine(event)}</p>
      <p className={`laptop-booking-price${hasFreeBooking(event) ? " free-price" : ""}`}><b>{bookingPriceText(event)}</b><span>{bookingPriceLabel(event)}</span></p>
      <LandingSeatCount event={event} counts={counts} />
      <div className="laptop-plan-actions">
        {plans.length > 1 && <button className="btn btn-white btn-sm" type="button" aria-label="Previous plan" onClick={() => carousel.current?.stepBy(-1)}>←</button>}
        <Link href={eventUrl(event)} className="btn btn-sun btn-sm">{action} <Arrow /></Link>
        {plans.length > 1 && <button className="btn btn-white btn-sm" type="button" aria-label="Next plan" onClick={() => carousel.current?.stepBy(1)}>→</button>}
      </div>
    </div>
  </div>;
}

export function LaptopCategories() {
  const laptop = useLaptopLanding();
  const { list, ready } = useCityPlans();
  const entries = [["food", "Food & cafés", "Good food, better company.", "🍽"], ["games", "Games & talk", "Play, laugh and connect.", "🎲"], ["sports", "Sports", "Move and meet new people.", "🏸"], ["night", "Nightlife", "Make an evening of it.", "🌙"]];
  if (!laptop || !ready) return null;
  return <section className="wrap laptop-categories" aria-labelledby="laptop-categories-heading">
    <div className="laptop-section-heading"><h2 id="laptop-categories-heading">Find your kind of meetup</h2><Link href="/events/">Explore all <Arrow /></Link></div>
    <div className="laptop-category-grid">{entries.map(([cat, title, desc, icon]) => {
      const event = list.find(e => e.cat === cat);
      const image = event && coverOf(event);
      return <Link className="laptop-category-card" key={cat} href={"/events/?cat=" + cat}>
        <div><h3>{title}</h3><p>{desc}</p><Arrow /></div>
        {image ? <img src={image} alt="" loading="lazy" /> : <span aria-hidden="true">{icon}</span>}
      </Link>;
    })}</div>
  </section>;
}

/* ---------- "Overheard at the table": real reviews, each with photos of that plan ---------- */
export function Overheard() {
  const { city, byId } = useApp();
  const { data: reviews, loaded } = useFeaturedReviews(city);
  if (!loaded || !reviews.length) return null;
  return (
    <section className="wrap sec overheard">
      <div className="sec-head"><div><span className="eyebrow">Overheard at the table</span><h2 className="h2">Come alone. <span className="serif">Leave with a group chat.</span></h2></div></div>
      <Gallery label="Reviews" auto={7200}>
          {reviews.map((r, k) => {
            const e = byId(r.plan_ref);
            const title = r.event_title ?? e?.title.split(" · ")[0] ?? "a minglos plan";
            return (
              <motion.figure key={r.first_name + r.created_at} className="oh-card" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.55, ease, delay: Math.min(k, 3) * 0.08 }}>
                <div className="oh-top">
                  <blockquote>“{r.comment}”</blockquote>
                </div>
                <figcaption>
                  <span><b>{r.first_name}</b> · {title}<small aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}</small></span>
                  <Link href={e ? eventUrl(e) : "/past/"}>See this plan</Link>
                </figcaption>
              </motion.figure>
            );
          })}
      </Gallery>
    </section>
  );
}

/* ---------- compact rows: free this week, ₹99 plans (real plans only, hidden when empty) ---------- */
function PlanRow({ e, now, soldOut }: { e: MeetEvent; now: number; soldOut: boolean }) {
  const { today } = useApp();
  const img = coverOf(e);
  const phase = eventPhase(e, now);
  const state = phase === "live" ? "live" : phase === "ended" ? "ended" : "";
  return (
    <Link href={eventUrl(e)} className="pr-row">
      <span className={`pr-pic ${state ? `pr-${state}` : ""}`}>{img ? (/* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="" loading="lazy" />) : <Poster e={e} badge={false} />}{state && <i className={`pr-status ${state}`}><b />{state === "live" ? "Live" : "Ended"}</i>}</span>
      <span className="pr-txt"><b>{short(e.title)}</b><small>{relDay(e.date, today)} · {e.time} · {e.area}</small></span>
      <span className={`pr-price${hasFreeBooking(e) && !soldOut ? " free-row-price" : ""}`}>{soldOut ? "Waitlist" : hasFreeBooking(e) ? "FREE BOOKING" : priceShort(e)}</span>
    </Link>
  );
}
export function PriceRows() {
  const { ready, list, today } = useCityPlans();
  const now = useEventPhaseClock(list);
  const refs = useMemo(() => list.filter((e) => e.day < 7 && bookingState(e, now) === "open").map((e) => e.id), [list, now]);
  const counts = usePlanCounts(refs);
  if (!ready) return null;
  const daysLeft = 7 - ((today.getDay() + 6) % 7);
  const dates = nextBookableDates(list.filter((e) => e.day < daysLeft), counts, now);
  const free = dates.filter((e) => priceOk(e, "free")).slice(0, 4);
  const cheap = dates.filter((e) => priceOk(e, "99")).slice(0, 4);
  if (!free.length && !cheap.length) return null;
  const col = (t: string, sub: string, items: MeetEvent[], href: string) => !items.length ? null : (
    <Reveal className="pr-col">
      <div className="pr-head"><div><h3>{t}</h3><p>{sub}</p></div><Link href={href}>See all</Link></div>
      {items.map((e) => <PlanRow key={e.id} e={e} now={now} soldOut={isSoldOut(e, counts)} />)}
    </Reveal>
  );
  return (
    <section className="wrap sec price-rows">
      {col("Free plans near you", "This week · no booking fee. Extras may apply.", free, "/events/?price=free")}
      {col("₹99 plans", "Less than a coffee and cake.", cheap, "/events/?price=99")}
    </section>
  );
}

/* ---------- "Worth the trip": the next out-of-town plan as a wide banner ---------- */
export function TripBanner() {
  const { ready, list, today } = useCityPlans();
  const e = ready ? list.find((x) => x.cat === "trips") : undefined;
  if (!e) return null;
  const img = coverOf(e);
  return (
    <section className="wrap sec trip-sec">
      <div className="sec-head"><div><span className="eyebrow">Worth the trip</span><h2 className="h2">Out of town. <span className="serif">Plan ahead.</span></h2></div></div>
      <Reveal>
        <Link href={eventUrl(e)} className="trip-banner">
          {img ? (/* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="" loading="lazy" />) : <Poster e={e} badge={false} />}
          <span className="trip-shade" aria-hidden="true" />
          <span className="trip-txt">
            <small>{relDay(e.date, today)} · {e.time} · {e.area}</small>
            <b>{short(e.title)}</b>
            <span className="trip-cta">{hasFreeBooking(e) ? "FREE BOOKING" : priceShort(e)} · See the plan <Arrow /></span>
          </span>
        </Link>
      </Reveal>
    </section>
  );
}

/* ---------- "Been there": plans that already happened, stamped ---------- */
export function BeenThere() {
  const { ready, city } = useApp();
  const { rows, loading, error, reload } = useHostedMemories(city);
  if (!ready) return null;
  return (
    <section className="wrap sec been">
      <div className="sec-head"><div><span className="eyebrow">Been there, together</span><h2 className="h2">Everyone <span className="serif">wanted in.</span></h2></div><Link className="btn btn-white" href="/past/">Past nights</Link></div>
      {error ? <div role="alert"><p>{error}</p><button className="btn btn-white" onClick={reload}>Retry</button></div> : loading ? <div className="skeleton" style={{ minHeight: 220 }} /> : rows?.length ? <Gallery label="Past plans">
        {rows.slice(0, 10).map((e) => (
          <Link key={e.plan_ref} href={`/past/?diary=${encodeURIComponent(e.plan_ref)}`} className="been-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <MemoryImage src={e.cover} alt={`Meetup photo · ${e.title}`} loading="lazy" />
            <span className="been-stamp" aria-hidden="true">Happened</span>
            <b>{short(e.title)}</b><small>{new Date(e.starts_at).getDate()} {MON[new Date(e.starts_at).getMonth()]} · {e.area}</small>
          </Link>
        ))}
      </Gallery> : <div className="been-empty">Real photos from hosted meetups will appear here.</div>}
    </section>
  );
}

/* ---------- Trending now: Secret Santa straight from the homepage ---------- */
// Snowflakes: fixed positions (same on server and phone, so no hydration mismatch), drift only with motion allowed.
const FLAKES = [[6, 0, 9], [14, -3, 11], [23, -7, 8], [31, -1, 12], [42, -5, 10], [53, -2, 9], [61, -8, 13], [70, -4, 10], [78, -6, 12], [87, -1, 9], [94, -5, 11]];
export function TrendingSanta() {
  const [featured, setFeatured] = useState(DEFAULT_TRENDING_GAME);
  useEffect(() => {
    let active = true, version = 0;
    const sb = getSupabase();
    if (!sb) return;
    const load = async () => {
      const current = ++version;
      try {
        const { data, error } = await sb.rpc("homepage_trending_game");
        if (active && current === version && !error && trendingGame(data)) setFeatured(data as string);
      } catch { /* keep current banner during an outage */ }
    };
    void load();
    const timer = window.setInterval(load, 60000);
    const visible = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, []);
  const game = trendingGame(featured)!;
  const isSanta = game.id === DEFAULT_TRENDING_GAME;
  const cover = trendingCover(game.id);
  const gameHref = gamePath(game.id);
  return (
    <section className="wrap trend-sec" aria-labelledby="trend-h">
      <Reveal className="trend">
        {isSanta && <span className="trend-snow" aria-hidden="true">
          {FLAKES.map(([x, d, s], k) => <i key={k} style={{ left: `${x}%`, animationDelay: `${d}s`, animationDuration: `${s}s` }} />)}
        </span>}
        <div className="trend-txt">
          <span className="trend-tag"><b aria-hidden="true" />Trending now</span>
          <h2 id="trend-h">{isSanta ? "Secret Santa 🎅" : game.name}</h2>
          <p>{isSanta ? "Draw names, keep it secret, reveal on the big day. Play on one phone or online with friends." : game.description}</p>
          <div className="trend-ctas">
            <Link className="btn btn-sun btn-arrow" href={gameHref}>Play Now <span className="btn-ic"><Arrow /></span></Link>
            <Link className="trend-link" href={isSanta ? "/santa/" : `/play/?game=${game.id}`}>Play online with friends</Link>
          </div>
        </div>
        <Link href={gameHref} className="trend-art" aria-label={`Open ${game.name}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover} alt="" loading="lazy" />
        </Link>
      </Reveal>
    </section>
  );
}
