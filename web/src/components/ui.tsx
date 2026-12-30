"use client";
import { responsiveImage } from "@/lib/responsive-images";
import { motion, type HTMLMotionProps } from "framer-motion";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePublicEventPath } from "./PublicEventLinks";
import { useApp } from "./AppProvider";
import { burstFrom, buzz, useTilt } from "./fx";
import { CONFIG } from "@/lib/config";
import { CATEGORIES } from "@/lib/data";
import { DOW, MON, type MeetEvent, bookingClosesAt, bookingState, cityName, dayPart, endsAt, eventPhase, hostLine, palette, hasFreeBooking, bookingPriceLabel, bookingPriceText, startsAt, runningCover, relDay, startOfToday } from "@/lib/events";
import { usePlanCount } from "@/lib/eventMedia";
import exploreCard from "./ExploreEventCard.module.css";

export const ease = [0.2, 0.8, 0.2, 1] as const;

/** Fades + lifts in when scrolled into view (once). */
export function Reveal({ delay = 0, y = 24, ...props }: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px 0px" }} transition={{ duration: 0.6, ease, delay }} {...props} />
  );
}

export function DateBadge({ date }: { date: Date }) {
  return (
    <div className="dbadge"><b>{DOW[date.getDay()].toUpperCase()}</b><i>{date.getDate()}</i><small>{MON[date.getMonth()].toUpperCase()}</small></div>
  );
}

const SOFT_POSTERS: [string, string][] = [
  ["#DFE4D5", "#C98F6E"], ["#E8DDC9", "#8E9C6E"], ["#EFE6DA", "#B9774F"], ["#D3D9C9", "#A8735C"],
  ["#F3D9CB", "#7E8C5A"], ["#E7EBDF", "#C08A66"], ["#EADFCC", "#6F7D52"], ["#E3E7DA", "#B07A60"],
];
export function Poster({ e, title = false, badge = true, className = "", freeBooking = false, priority = false }: { e: MeetEvent; title?: boolean; badge?: boolean; className?: string; freeBooking?: boolean; priority?: boolean }) {
  // Linen & Sage: soft grounds with one warm accent, picked from the plan's palette number
  const [bg, ac] = SOFT_POSTERS[(e.pal >= 0 ? e.pal : 0) % SOFT_POSTERS.length] ?? palette(e.pal);
  const dark = false;
  const cover = runningCover(e) || e.image;
  return (
    <div className={`poster p-${e.pattern}${dark ? " dark" : ""} ${className}`} style={{ ["--bg" as string]: bg, ["--ac" as string]: ac }}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="photo" src={cover} {...responsiveImage(cover, className === "plan-thumb" ? "120px" : badge ? "(max-width: 600px) 48vw, 360px" : "(max-width: 600px) 100vw, 680px")} alt={priority ? `Cover for ${e.title}` : ""} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />
      ) : (
        <>
          <div className="blob" />
          <span className="em" aria-hidden="true">{e.emoji}</span>
        </>
      )}
      {title && !cover && <span className="ptitle">{e.title.split(" · ")[0]}</span>}
      {badge && <DateBadge date={e.date} />}
      {freeBooking && <span className="free-card-badge">FREE BOOKING</span>}
    </div>
  );
}

/** Host avatar: photo from the database when there is one, else a coloured initial. */
export function HostAv({ h }: { h: { name: string; color: string; photo_url?: string | null } }) {
  return (
    <div className="av" style={{ background: h.color }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {h.photo_url ? <img src={h.photo_url} alt={h.name} loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : h.name[0]}
    </div>
  );
}

export function SaveButton({ id, label = false, className = "" }: { id: string; label?: boolean; className?: string }) {
  const { isSaved, savedIds, toggleSave } = useApp();
  const on = isSaved(id);
  return (
    <motion.button whileTap={{ scale: 0.85 }} className={`${label ? "btn btn-white btn-sm" : "save-btn"} ${on ? "on" : ""} ${className}`}
      aria-label={on ? "Remove from saved" : "Save"} aria-pressed={on}
      onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); if (!on) { burstFrom(ev.currentTarget, ["💖", "💕", "✨"], 9); buzz(); } toggleSave(id, on && savedIds.length === 1); }}>
      <motion.span key={String(on)} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 15 }}>
        {on ? "♥" : "♡"}
      </motion.span>
      {label && (on ? " Saved" : " Save")}
    </motion.button>
  );
}

/* Lines in the same `group` (e.g. every card title on the page) share one size, so cards look even.
   A line that needs to go below the group's `floor` shrinks on its own; it never drags the whole group down. */
const FIT_GROUPS = new Map<string, { els: Set<HTMLElement>; floor: number }>();
const FIT_PENDING = new Set<string>();
function fitGroup(g: string) {
  if (FIT_PENDING.has(g)) return; FIT_PENDING.add(g);
  requestAnimationFrame(() => {
    FIT_PENDING.delete(g);
    const grp = FIT_GROUPS.get(g); if (!grp) return;
    let size = Infinity;
    grp.els.forEach((el) => { const n = Number(el.dataset.fit); if (n >= grp.floor) size = Math.min(size, n); });
    grp.els.forEach((el) => { const n = Number(el.dataset.fit); el.style.fontSize = `${n < size ? n : size === Infinity ? n : size}px`; });
  });
}

/** One line, always: the text shrinks (down to `min` px) until it fits its box, on every screen size. */
export function FitLine({ as: Tag = "span", className = "", min = 10, group, floor = 0, children }: { as?: "span" | "h3" | "b" | "p" | "div"; className?: string; min?: number; group?: string; floor?: number; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    if (group) { const g = FIT_GROUPS.get(group) ?? { els: new Set<HTMLElement>(), floor }; g.els.add(el); FIT_GROUPS.set(group, g); }
    let last = -1;
    const fit = () => {
      const w = el.clientWidth; if (w === last) return; last = w;   // only when the box width changes (not on our own font change)
      el.style.fontSize = "";
      let fs = parseFloat(getComputedStyle(el).fontSize);
      // real text width (sub-pixel), not scrollWidth: a 0.4px overflow still shows "…"
      const rg = document.createRange(); rg.selectNodeContents(el);
      const over = () => rg.getBoundingClientRect().width > el.getBoundingClientRect().width - 0.75;
      if (fs > min && over()) {
        // Find the smallest half-pixel reduction that fits, limiting forced layouts.
        const base = fs;
        let lo = 1, hi = Math.ceil((base - min) * 2);
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2);
          el.style.fontSize = `${base - mid / 2}px`;
          if (over()) lo = mid + 1;
          else hi = mid;
        }
        fs = Math.max(min, base - lo / 2);
        el.style.fontSize = `${fs}px`;
      }
      el.dataset.fit = String(fs);
      if (group) fitGroup(group);
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    // the web font arrives after the first paint and makes text wider: measure again once it's in
    let alive = true;
    const refit = () => { if (alive) { last = -1; fit(); } };
    document.fonts?.ready.then(refit);
    document.fonts?.addEventListener?.("loadingdone", refit);
    return () => { alive = false; document.fonts?.removeEventListener?.("loadingdone", refit); ro.disconnect(); if (group) { FIT_GROUPS.get(group)?.els.delete(el); fitGroup(group); } };
  }, [children, min, group, floor]);
  const T = Tag as React.ElementType;
  return <T ref={ref} className={`fit1 ${className}`}>{children}</T>;
}

import { isSoloEvent } from "@/lib/tribes";

/** Confirmed alternate calendar dates only; the selected occurrence is never repeated. */
export function ticketRepeatDates(e: MeetEvent, occurrences: MeetEvent[] = []): string {
  const selected = e.date.getTime();
  const dates = [...new Map(occurrences.filter(other => other.date.getTime() > selected)
    .map(other => [other.date.getTime(), other.date])).values()].sort((a, b) => +a - +b);
  const labels = dates.map((date, i) => {
    const next = dates[i + 1];
    return next && next.getMonth() === date.getMonth() && next.getFullYear() === date.getFullYear()
      ? String(date.getDate()) : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(date.getFullYear() !== e.date.getFullYear() ? {year: "numeric"} : {}) });
  });
  return labels.length > 1 ? labels.slice(0, -1).join(", ") + " and " + labels.at(-1) : labels[0] ?? "";
}

/** Shared ticket copy; no changes to booking eligibility, price or event routes. */
export function EventTicketDetails({ e, place, now, status, repeatEvents, capacity, availability, children, weekly = false, extra }: {
  e: MeetEvent; place: string; now: number; status: string; repeatEvents?: MeetEvent[]; capacity?: number;
  availability?: string; children?: React.ReactNode; weekly?: boolean; extra?: React.ReactNode;
}) {
  const ended = eventPhase(e, now) === "ended";
  const open = bookingState(e, now) === "open";
  const repeats = open ? ticketRepeatDates(e, repeatEvents) : "";
  const Heading = weekly ? "h4" : "h3";
  return <div className={`${exploreCard.content} ${weekly ? "week-event-copy" : "card-body"}`}>
    <Heading className={`${exploreCard.title} ${weekly ? "week-event-title" : "event-card-line"}`}>{e.title}</Heading>
    <p className={`${exploreCard.meta} ${weekly ? "week-event-meta" : ""}`}>
      <span className={exploreCard.clock} aria-hidden="true" />
      <span>{relDay(e.date, startOfToday())}, {e.time}{!ended && <> · {bookingPriceText(e)}</>}{place && <> · <span className="card-place">{place}</span></>}</span>
    </p>
    {repeats && <p className={exploreCard.repeats}>Also {repeats}</p>}
    {extra}
    <p className={`${exploreCard.group} ${weekly ? "week-event-status" + (open ? " taking" : "") : open ? "card-stats" : "card-event-status"}`}>
      {open && <span className={exploreCard.statusDot} aria-hidden="true" />}{status}{open && capacity !== undefined && <> · Planned for {capacity}</>}
      {open && availability && <span className={exploreCard.availability}> · {availability}</span>}
    </p>
    {children}
  </div>;
}

export function EventCard({ e, index = 0, extra, repeatEvents, compact = false, showCity = false }: { e: MeetEvent; index?: number; extra?: React.ReactNode; repeatEvents?: MeetEvent[]; compact?: boolean; showCity?: boolean }) {
  const { city } = useApp();
  const publicPath = usePublicEventPath(e.id);
  const real = e.key.startsWith("x");
  const cnt = usePlanCount(e.id, real);
  const left = cnt ? Math.max(0, e.seats - cnt.approved_seats) : e.left;
  const hasCapacity = Number.isFinite(left) && Number.isFinite(e.seats) && e.seats > 0;
  const cityLabel = cityName(e.city);
  const place = (showCity || city === "all") && e.area && e.area !== cityLabel ? `${e.area} · ${cityLabel}` : e.area || cityLabel;
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const next = [startsAt(e).getTime(), endsAt(e).getTime(), bookingClosesAt(e).getTime()].filter((at) => at > clock).sort((a, b) => a - b)[0];
    if (!next) return;
    const timer = window.setTimeout(() => setClock(Date.now()), Math.max(50, next - Date.now() + 80));
    return () => window.clearTimeout(timer);
  }, [e, clock]);
  const st = bookingState(e, clock);
  const phase = eventPhase(e, clock);
  const live = phase === "live";
  const ended = phase === "ended";
  const free = hasFreeBooking(e);
  const animated = !compact && !ended;
  const tilt = useTilt(6);
  const capacity = Number.isFinite(e.seats) && e.seats > 0 ? e.seats : undefined;
  const status = ended ? "Ended" : st !== "open" ? live ? "Live · booking closed" : "Booking closed"
    : hasCapacity && left === 0 ? "Full · join the waitlist" : live ? "Live · group forming" : hasCapacity ? "Group forming" : "Check availability";
  const availability = st === "open" && hasCapacity && left > 0 && left < e.seats
    ? `${left} seats left${cnt && cnt.waitlisted > 0 ? ` · ${cnt.waitlisted} waiting` : ""}`
    : st === "open" && cnt && cnt.waitlisted > 0 ? `${cnt.waitlisted} waiting` : undefined;
  return (
    <motion.article className={`card ${exploreCard.ticket}${ended ? " card-closed" : ""}${live ? " card-live" : ""}${free && !ended ? " card-free-booking" : ""}`} style={animated ? { ...tilt.style, ["--gx" as string]: tilt.glareX } : undefined} {...(animated ? tilt.handlers : {})}
      initial={animated ? { opacity: 0, y: 48, scale: 0.92, rotate: index % 2 ? 3 : -3 } : false} whileInView={{ opacity: 1, y: 0, scale: 1, rotate: 0 }} viewport={{ once: true, margin: "0px 0px -40px 0px" }}
      transition={{ type: "spring", stiffness: 170, damping: 19, delay: (index % 2) * 0.08 }}>
      <div className={exploreCard.image}><div className={exploreCard.media}><Poster e={e} badge={false} className={exploreCard.cover} freeBooking={false} />
        {!ended && <SaveButton id={e.id} className={exploreCard.save} />}
      </div></div>
      <EventTicketDetails e={e} place={place} now={clock} status={status} capacity={capacity} repeatEvents={repeatEvents} availability={availability} extra={st === "open" ? extra : undefined}>
        {!ended && <div className={exploreCard.notes}>
          {isSoloEvent(e) && <span className="solo-event-label">Come Alone Club</span>}
          {(e.audience === "women" || e.audience === "men") && <span className="event-audience">{e.audience === "women" ? "Women only" : "Men only"}</span>}
          <span className={exploreCard.qualifier}>{bookingPriceLabel(e)}</span>
          <span className={exploreCard.qualifier}>{hostLine(e)}</span>
        </div>}
      </EventTicketDetails>
      <Link prefetch={false} className="card-link" href={publicPath} aria-label={free && st === "open" ? `${e.title}, free booking` : e.title}><span className={`${exploreCard.arrow} x-card-action`} aria-hidden="true">→</span></Link>
    </motion.article>
  );
}

/** Shimmer placeholder matching the event card's image and text proportions. */
export function EventCardSkeleton() {
  return <div className={`event-card-skeleton ${exploreCard.skeletonCard}`} aria-hidden="true"><div className="skeleton ecs-image" /><div className="ecs-copy"><div className="skeleton ecs-line wide" /><div className="skeleton ecs-line" /><div className="skeleton ecs-line short" /></div></div>;
}

export function EventGridSkeleton({ count = 6, className = "" }: { count?: number; className?: string }) {
  return <div className={`grid ${className}`} role="status" aria-label="Loading plans">{Array.from({ length: count }, (_, i) => <EventCardSkeleton key={i} />)}</div>;
}

export function MemoryGridSkeleton({ count = 6 }: { count?: number }) {
  return <div className="memory-grid-skeleton" role="status" aria-label="Loading meetup memories">
    {Array.from({ length: count }, (_, i) => <div className="memory-card-skeleton" key={i} aria-hidden="true"><div className="skeleton mcs-image" /><div className="skeleton mcs-line short" /><div className="skeleton mcs-line" /></div>)}
  </div>;
}

export function PageContentSkeleton() {
  return <div className="page-content-skeleton" role="status" aria-label="Loading event details">
    <div className="skeleton pcs-kicker" /><div className="skeleton pcs-title" />
    <div className="pcs-layout"><div className="pcs-main"><div className="skeleton pcs-hero" /><div className="skeleton pcs-line" /><div className="skeleton pcs-line short" /><div className="skeleton pcs-block" /></div><div className="skeleton pcs-side" /></div>
  </div>;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="empty" style={{ gridColumn: "1/-1" }}><b>{title}</b>{children}</div>;
}

export function Chips({ value, onChange, counts }: { value: string; onChange: (id: string) => void; counts?: Record<string, number> }) {
  return (
    <div className="chips" role="tablist">
      {(CATEGORIES as { id: string; label: string; icon: string }[]).map((c) => (
        <motion.button key={c.id} whileTap={{ scale: 0.9 }} className={`pill chip ${value === c.id ? "on" : ""}`} role="tab" aria-selected={value === c.id} onClick={() => { onChange(c.id); buzz(); }}>
          {value === c.id && <motion.span layoutId="chip-on" className="chip-bg" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
          <span className="chip-txt">{c.icon} {c.label}{counts && <span className="muted" style={{ marginLeft: 4, color: value === c.id ? "#BDB8D0" : undefined }}>{counts[c.id] ?? 0}</span>}</span>
        </motion.button>
      ))}
    </div>
  );
}

/** Opens WhatsApp with a pre-written message (the request goes to the minglos team). */
export function WhatsAppDone({ text, heading, link }: { text: string; heading: string; link: string }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 22 }}
      style={{ textAlign: "center", padding: "8px 0" }}>
      <div style={{ fontSize: 44 }}>✅</div>
      <h3 style={{ fontSize: 22, letterSpacing: "-.03em", margin: "6px 0" }}>{heading}</h3>
      <p className="muted" style={{ marginBottom: 14 }}>Last step: send the message we&apos;ve written for you.</p>
      <a className="btn btn-sun btn-block" href={link} target="_blank" rel="noopener noreferrer">Contact the team →</a>
      <p className="fine" style={{ marginTop: 8 }}>{text.split("\n")[0]}</p>
    </motion.div>
  );
}

/* ---------- sorting events: type, who can come, day or night (Discover + Explore) ---------- */
export type SortF = { cat: string; aud: string; part: string };
export const SORT_ALL: SortF = { cat: "all", aud: "all", part: "all" };
export const sortOk = (e: MeetEvent, f: SortF) =>
  (f.cat === "all" || e.cat === f.cat) && (f.aud === "all" || e.audience === f.aud) && (f.part === "all" || dayPart(e) === f.part);
export function SortBar({ v, onChange, withCat = true, id }: { v: SortF; onChange: (f: SortF) => void; withCat?: boolean; id?: string }) {
  const set = (k: keyof SortF, x: string) => { onChange({ ...v, [k]: x }); buzz(); };
  return (
    <div className="sort-bar" role="group" aria-label="Sort plans">
      {withCat && <select className="select" value={v.cat} aria-label="Type of plan" onChange={(e) => set("cat", e.target.value)}>
        {(CATEGORIES as { id: string; label: string; icon: string }[]).map((c) => <option key={c.id} value={c.id}>{c.id === "all" ? "All types" : `${c.icon} ${c.label}`}</option>)}
      </select>}
      <select className="select" value={v.aud} aria-label="Who can come" onChange={(e) => set("aud", e.target.value)}>
        <option value="all">Everyone</option><option value="mixed">👫 Mixed</option><option value="women">👩 Girls only</option><option value="men">👨 Boys only</option>
      </select>
      <div className="seg sort-part" role="radiogroup" aria-label="Day or night">
        {([["all", "Any time"], ["day", "☀️ Day"], ["night", "🌙 Night"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={v.part === k} className={v.part === k ? "on" : ""} onClick={() => set("part", k)}>
            {v.part === k && <motion.span layoutId={`part-on-${id ?? (withCat ? "a" : "b")}`} className="seg-bg" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}<span>{l}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

