"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { lockScroll } from "@/lib/scrollLock";
import { useApp } from "../AppProvider";
import { EventCard, EventGridSkeleton, SORT_ALL, type SortF, sortOk } from "../ui";
import { CATEGORIES } from "@/lib/data";
import { PRICE_BANDS, type MeetEvent, addDays, fmtDay, hostNames, priceOk, relDay, isExploreEvent, bookingState, eventSeriesKey } from "@/lib/events";
import { NotHost } from "../host/useIsHost";
import { useTribes } from "../CommunityDiscovery";
import { FamiliarFaces } from "../FamiliarFaces";
import { isSoloEvent, tribeScore, rankForTribes } from "@/lib/tribes";
import { DiaryCards, useHostedMemories } from "../Diary";
import { PlansMap } from "../Home";
import styles from "./EventsPage.module.css";
import filterStyles from "./ExploreFilters.module.css";

const WHENS = ["all", "today", "tomorrow", "weekend", "week", "next", "later"];
const PHONE_QUERY = "(max-width: 767px)";
function subscribePhone(update: () => void) {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
const phoneSnapshot = () => window.matchMedia(PHONE_QUERY).matches;
const serverPhoneSnapshot = () => false;

export default function EventsPage() {
  const phone = useSyncExternalStore(subscribePhone, phoneSnapshot, serverPhoneSnapshot);
  const { ready, catalogError, customLoaded, upcoming, inCity, today, city, cities } = useApp();
  const selected = cities.find(c => c.is_live && c.slug === city);
  const params = useSearchParams();
  const prefs = useTribes();
  const solo = params.get("solo") === "1", tribe = params.get("tribe") === "1";
  const clubArchive = solo && params.get("club") === "1";
  const [q, setQuery] = useState(params.get("q") ?? "");
  useEffect(() => { setQuery(new URLSearchParams(window.location.search).get("q") ?? ""); }, [params]);
  const setQ = (v: string) => { setQuery(v); setParam("q", v); };
  const cat = CATEGORIES.some((c: any) => c.id === params.get("cat")) ? (params.get("cat") as string) : "all";
  const when = WHENS.includes(params.get("when") ?? "") ? (params.get("when") as string) : "all";
  const price = PRICE_BANDS.some(([v]) => v === params.get("price")) ? (params.get("price") as string) : "all";
  const setPrice = (v: string) => setParam("price", v);
  const date = params.get("date");
  const setDate = (date: string | null) => {
    const u = new URLSearchParams(window.location.search);
    if (date) { u.set("date", date); u.delete("when"); } else u.delete("date");
    window.history.replaceState(null, "", window.location.pathname + (u.size ? "?" + u : ""));
  };
  const [shownDays, setShownDays] = useState(when === "all" ? 7 : 28);
  const sort: SortF = { ...SORT_ALL, aud: ["women","men","mixed"].includes(params.get("aud") ?? "") ? params.get("aud")! : "all", part: ["day","night"].includes(params.get("part") ?? "") ? params.get("part")! : "all" };
  const setSort = (v: SortF) => {
    const u = new URLSearchParams(window.location.search);
    for (const [key, value] of [["aud", v.aud], ["part", v.part]]) { if (value === "all") u.delete(key); else u.set(key, value); }
    window.history.replaceState(null, "", window.location.pathname + (u.size ? "?" + u : ""));
  };
  const [view, setView] = useState<"list" | "map">(params.get("view") === "map" ? "map" : "list");

  const setParam = (k: string, v: string) => {
    const u = new URLSearchParams(window.location.search);
    (k !== "q" && v === "all") || !v ? u.delete(k) : u.set(k, v);
    if (k === "solo" && v !== "1") u.delete("club");
    window.history.replaceState(null, "", window.location.pathname + (u.size ? "?" + u : ""));
  };

  const td = today.getDay(), satOff = (6 - td + 7) % 7;
  const weekendDays = td === 0 ? [0] : [satOff, satOff + 1];
  const whenOk = (e: MeetEvent) => ({ all: true, today: e.day === 0, tomorrow: e.day === 1, weekend: weekendDays.includes(e.day) && e.day <= 6,
    week: e.day <= 6, next: e.day > 6 && e.day <= 13, later: e.day > 13 } as Record<string, boolean>)[when];
  const priceFits = (e: MeetEvent) => priceOk(e, price);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => setNow(Date.now()); update();
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const base = useMemo(() => upcoming.filter(e => clubArchive || (solo ? !!selected && e.city === selected.slug : inCity(e))).filter(e => isExploreEvent(e, now)), [upcoming, inCity, now, selected, solo, clubArchive]);
  const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const openOnly = params.get("booking") === "open";
  const canRequest = (e: MeetEvent) => bookingState(e, now) === "open";
  const matching = base.filter(e => sortOk(e, { ...sort, cat: "all" }) && priceFits(e) &&
    (!openOnly || canRequest(e)) && (!solo || isSoloEvent(e)) && (!tribe || !prefs.items.length || tribeScore(e.cat,isSoloEvent(e),prefs.items)>0) &&
    terms.every((term) => `${e.title} ${e.area} ${hostNames(e)} ${e.cat}`.toLowerCase().includes(term)));
  const inRange = matching.filter(e => whenOk(e) && (!date || fmtDay(e.date) === date));
  const list = inRange.filter(e => cat === "all" || e.cat === cat);

  const series = new Map<string, MeetEvent[]>();
  const groupDates = !date && when === "all";
  if (groupDates) for (const e of list) {
    if (!canRequest(e)) continue;
    const key = eventSeriesKey(e);
    const dates = series.get(key) ?? [];
    dates.push(e);
    series.set(key, dates);
  }
  const byDay = new Map<string, MeetEvent[]>();
  list.forEach((e) => {
    const first = series.get(eventSeriesKey(e))?.[0];
    if (first && canRequest(e) && first.id !== e.id) return;
    const k = fmtDay(e.date); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k)!.push(e); });
  const days = [...byDay.entries()];
  const displayPlans = days.flatMap(([, events]) => events);
  const visible = date ? days : days.slice(0, shownDays);
  const personalisedCards = useMemo(() => rankForTribes(displayPlans, prefs.items), [displayPlans, prefs.items]);
  const visibleCards = groupDates && prefs.items.length ? personalisedCards.slice(0, Math.max(12, shownDays * 3)) : visible.flatMap(([,evs])=>evs);

  // Mobile groups the same selected results by day; retain series collapsing,
  // personalised selection, date range, and pagination on every viewport.
  const phoneGroups = new Map<string, MeetEvent[]>();
  if (phone) {
    for (const e of visibleCards) {
      const key = fmtDay(e.date);
      if (!phoneGroups.has(key)) phoneGroups.set(key, []);
      phoneGroups.get(key)!.push(e);
    }
  }
  const phoneDays = [...phoneGroups.entries()].sort((a, b) => a[1][0].day - b[1][0].day);

  const counts: Record<string, number> = { all: inRange.length };
  inRange.forEach((e) => { counts[e.cat] = (counts[e.cat] || 0) + 1; });
  const perDay: Record<string, number> = {};
  matching.filter((e) => cat === "all" || e.cat === cat).forEach((e) => { const k = fmtDay(e.date); perDay[k] = (perDay[k] || 0) + 1; });

  // ---------- filters panel + active chips (same filters as before, one calm place) ----------
  const [open, setOpen] = useState(false);
  const filterBtn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const filterOpener = useRef<HTMLButtonElement | null>(null);
  // the filters dialog: page behind stops scrolling, Escape closes it, focus moves in and comes back
  useEffect(() => {
    if (!open) return;
    const unlock = lockScroll();
    const btn = filterOpener.current ?? filterBtn.current;
    const t = setTimeout(() => closeBtn.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false);
      if (e.key !== "Tab") return;
      const items = document.querySelectorAll<HTMLElement>("#x-filters button:not(:disabled), #x-filters select:not(:disabled)");
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } };
    document.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); unlock(); document.removeEventListener("keydown", onKey); btn?.focus(); };
  }, [open]);

  const WHEN_L: Record<string, string> = { all: "All dates", today: "Today", tomorrow: "Tomorrow", weekend: "This weekend", week: "This week", next: "Next week", later: "Later" };
  const AUD_L: Record<string, string> = { all: "Any audience", mixed: "Open to everyone", women: "Women only", men: "Men only" };
  const PART_L: Record<string, string> = { all: "Any time", day: "Day", night: "Night" };
  const priceL = (v: string) => PRICE_BANDS.find(([b]) => b === v)?.[1] ?? v;
  const setWhen = (v: string) => {
    const u = new URLSearchParams(window.location.search); u.delete("date");
    if (v === "all") u.delete("when"); else u.set("when", v);
    setShownDays(v === "all" ? 7 : 28);
    window.history.replaceState(null, "", window.location.pathname + (u.size ? "?" + u : ""));
  };
  const clearAll = () => {
    const url = new URLSearchParams();
    setQuery("");
    if (view === "map") url.set("view", view);
    setShownDays(7);
    window.history.replaceState(null, "", window.location.pathname + (url.size ? "?" + url : ""));
  };
  const active: [string, () => void][] = [];
  if (cat !== "all") active.push([CATEGORIES.find((item: { id: string }) => item.id === cat)?.label ?? cat, () => setParam("cat", "")]);
  if (solo) active.push(["Come Alone Club", () => setParam("solo", "")]);
  if (tribe) active.push(["My tribe", () => setParam("tribe", "")]);
  if (openOnly) active.push(["Taking requests", () => setParam("booking", "")]);
  if (q) active.push([`“${q}”`, () => setQ("")]);
  if (date) active.push([date, () => setDate(null)]);
  if (when !== "all" && !date) active.push([WHEN_L[when], () => setWhen("all")]);
  if (price !== "all") active.push([priceL(price), () => setPrice("all")]);
  if (sort.aud !== "all") active.push([AUD_L[sort.aud], () => setSort({ ...sort, aud: "all" })]);
  if (sort.part !== "all") active.push([PART_L[sort.part], () => setSort({ ...sort, part: "all" })]);
  const nFilters = active.filter(([l]) => !l.startsWith("“")).length;
  const cats = (CATEGORIES as { id: string; label: string }[]).filter((c) => c.id === "all" || c.id === cat || counts[c.id]);
  const group = (title: string, opts: [string, string][], cur: string, pick: (v: string) => void) => (
    <fieldset className="xf-group">
      <legend>{title}</legend>
      <div className="xf-opts">{opts.map(([v, l]) => <button key={v} type="button" className={`pill ${cur === v ? "on" : ""}`} aria-pressed={cur === v} onClick={() => pick(v)}>{l}</button>)}</div>
    </fieldset>
  );

  const cardFor = (e: MeetEvent, i: number) => {
    const dates = canRequest(e) ? series.get(eventSeriesKey(e)) : undefined;
    return <EventCard key={e.id} e={e} index={i} compact ticket showCity={clubArchive} extra={dates && dates.length > 1 ? <small className={styles.repeatDates}>Also {[...new Set(dates.filter(d => d.id !== e.id).map(d => fmtDay(d.date)+(d.time===e.time?"":" · "+d.time)))].join(", ")}</small> : undefined} />;
  };
  return (
    <div data-compact-footer data-simple-explore={phone ? "" : undefined} className={solo ? `wrap explore ${filterStyles.club}` : "wrap explore"}>
      <section className="x-hero" data-plain-explore={!solo ? "" : undefined}>
        {solo ? <>
          <h1>Come Alone Club <span className="serif">{clubArchive ? "All cities" : selected?.name}</span></h1>
          {clubArchive ? <a className="linkish" href="#past-solo">Past solo meetups ↓</a> : <Link className="linkish" href="/events/?solo=1&booking=open&club=1">Explore the club across all cities →</Link>}
        </> : <h1>Explore <span className="serif">meetups.</span></h1>}
        <p>Pick a date and request a seat for free. Any event fee is payable only after approval.</p>
      </section>

      <div className={`x-bar ${styles.tools}`}>
        <div className="srch-bar x-search">
          <svg className="ps-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <label htmlFor="explore-search" className="sr">Search plans</label>
          <input id="explore-search" type="search" value={q} placeholder="Search plans" onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
          {q && <button type="button" className="clear-query" aria-label="Clear search" onClick={() => { setQ(""); document.getElementById("explore-search")?.focus(); }}>×</button>}
        </div>
        <button ref={filterBtn} type="button" className={`x-filter-btn ${nFilters ? "set" : ""}`} aria-expanded={open} aria-controls="x-filters" onClick={e => { filterOpener.current = e.currentTarget; setOpen(o => !o); }}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
          Filters{nFilters > 0 && <b>{nFilters}</b>}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="x-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} aria-hidden="true" />
            <motion.div id="x-filters" className={"x-panel " + filterStyles.panel} role="dialog" aria-modal="true" aria-labelledby="filter-panel-title" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.22 }}>
              <div className="x-panel-head"><h2 id="filter-panel-title">Filters</h2><button ref={closeBtn} type="button" className="x-close" aria-label="Close filters" onClick={() => setOpen(false)}>✕</button></div>
              {group("When", WHENS.map((w) => [w, WHEN_L[w]]), date ? "" : when, setWhen)}
              <fieldset className="xf-group"><legend>Specific date</legend>
                <label className="mg-date-input">Choose a date <select value={date ?? ""} aria-label="Choose a specific date" onChange={e => setDate(e.target.value || null)}>
                  <option value="">Any date</option>
                  {ready && Array.from({ length: 28 }, (_, i) => {
                    const d = addDays(today, i), key = fmtDay(d), n = perDay[key] || 0;
                    return <option key={key} value={key}>{i === 0 ? "Today · " : ""}{key}{!catalogError && customLoaded ? ` · ${n} ${n === 1 ? "meetup" : "meetups"}` : ""}</option>;
                  })}
                </select></label>
                <p className="fine">Choose a date in the next 28 days or a date range above.</p>
              </fieldset>
              {group("Category", cats.map(c => [c.id, c.id === "all" ? "All categories" : c.label]), cat, (v) => setParam("cat", v))}
              {phone && <fieldset className="xf-group"><legend>Preferences</legend>
                <div className="xf-opts">
                  <button type="button" className={`pill ${solo ? "on" : ""}`} aria-pressed={solo} onClick={() => setParam("solo", solo ? "" : "1")}>Come Alone Club</button>
                  <button type="button" className={`pill ${tribe ? "on" : ""}`} aria-pressed={tribe} onClick={() => setParam("tribe", tribe ? "" : "1")}>My tribe</button>
                </div>
              </fieldset>}
              {group("Booking", [["all", "All booking statuses"], ["open", "Taking requests"]], openOnly ? "open" : "all", (v) => setParam("booking", v))}
              {group("Price", PRICE_BANDS.map(([v, l]) => [v, v === "all" ? "Any price" : phone && v === "free" ? "Free booking" : l]), price, setPrice)}
              {group("Who can come", Object.entries(AUD_L), sort.aud, (v) => setSort({ ...sort, aud: v }))}
              {group("Time of day", Object.entries(PART_L), sort.part, (v) => setSort({ ...sort, part: v }))}
              <div className="x-panel-foot">
                <button type="button" className="x-clear" onClick={clearAll}>Clear all</button>
                <button type="button" className="btn btn-sun" onClick={() => setOpen(false)}>{catalogError || !customLoaded ? "Apply filters" : `Show ${list.length} ${list.length === 1 ? "date" : "dates"}`}</button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {active.length > 0 && (
        <div className="x-active" aria-label="Filters in use"><span className="mg-filter-summary">Active filters:</span>
          {active.map(([l, off]) => <button key={l} type="button" className="x-chip" onClick={off} aria-label={`Remove ${l}`}>{l}<span aria-hidden="true">✕</span></button>)}
          <button type="button" className="x-clear" onClick={clearAll}>Clear all</button>
        </div>
      )}

      <div className={`x-quick-dates ${styles.dates}`} role="group" aria-label="Quick date filters">
        {([["all", "All dates"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["weekend", "This weekend"]] as const).map(([value, label]) => (
          <button key={value} type="button" className={`x-quick-date${!date && when === value ? " on" : ""}`} aria-label={label} aria-pressed={!date && when === value} onClick={() => setWhen(value)}>{value === "weekend" ? "Weekend" : label}</button>
        ))}
        {phone && <button type="button" className={`x-quick-date${date ? " on" : ""}`} aria-label="Choose a date" aria-haspopup="dialog" aria-expanded={open} aria-controls="x-filters" onClick={e => { filterOpener.current = e.currentTarget; setOpen(true); }}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
        </button>}
      </div>

      {phone ? <div className={`x-category-quick ${styles.categories}`} role="group" aria-label="Quick category filters">
        {cats.map(c => <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setParam("cat", c.id)}>{c.id === "all" ? "All" : c.label}</button>)}
      </div> : <div className="x-quick-dates x-category-quick" role="group" aria-label="Quick category filters">
        <button type="button" className={`x-quick-date${solo ? " on" : ""}`} aria-pressed={solo} onClick={() => setParam("solo", solo ? "" : "1")}>Come Alone Club</button>
        <button type="button" className={`x-quick-date${tribe ? " on" : ""}`} aria-pressed={tribe} onClick={() => setParam("tribe", tribe ? "" : "1")}>My tribe</button>
        <button type="button" className={`x-quick-date free-quick-filter${price === "free" ? " on" : ""}`} aria-pressed={price === "free"} onClick={() => setPrice(price === "free" ? "all" : "free")}>Free booking</button>
      </div>}
      {tribe && !prefs.items.length && <p role="status">{prefs.busy ? "Loading your interests…" : prefs.error || "Choose interests to personalise these plans."} <Link href="/profile/#my-tribe">Find My Tribe →</Link></p>}
      <div className="x-results">
        <span role="status">{!catalogError && ready && customLoaded ? groupDates && view === "list" && displayPlans.length !== list.length ? `${displayPlans.length} meetups · ${list.length} available dates` : `${list.length} event date${list.length === 1 ? "" : "s"}` : ""}{!catalogError && view === "map" ? " · public locations, private arrival instructions" : ""}</span>
        <div className="x-view" role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => { setView("list"); setParam("view", ""); }} aria-label="List view">List
          </button>
          <button type="button" role="tab" aria-selected={view === "map"} className={view === "map" ? "on" : ""} onClick={() => { setView("map"); setParam("view", "map"); }} aria-label="Map view">Map
          </button>
        </div>
      </div>
      {!catalogError && view === "map" && ready && list.length > 0 && <PlansMap list={list} showCity={clubArchive} />}

      {catalogError ? (
        <section className={styles.empty} role="alert" aria-labelledby="explore-error">
          <h2 id="explore-error">Plans couldn’t load</h2>
          <p>Check your connection and retry. Your search and filters will stay in place.</p>
          <div className={styles.actions}>
            <button type="button" className="btn btn-sun" onClick={() => location.reload()}>Retry</button>
            {(date || when !== "all") && <button type="button" className="btn btn-white" onClick={() => setWhen("all")}>Browse all dates</button>}
          </div>
        </section>
      ) : view === "map" && list.length > 0 ? null : !ready || !customLoaded ? (
        <div data-page-pending="true"><EventGridSkeleton count={6} className="x-grid" /></div>
      ) : visible.length ? (
        phone ? <div className={styles.dayList}>
          {phoneDays.map(([k, evs]) => {
            const day = evs[0].date;
            const relative = relDay(day, today);
            const label = evs[0].day <= 1 ? relative : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day.getDay()];
            return <section key={k} className={`x-day-group ${styles.dayGroup}`} data-explore-day={k}>
              <h2 className={styles.dayHeading}>{label} <span>{evs[0].day <= 1 ? k : k.split(" ").slice(1).join(" ")}</span></h2>
              <div className={`grid x-grid ${styles.ticketList}`}>{(groupDates ? evs : rankForTribes(evs, prefs.items)).map(cardFor)}</div>
            </section>;
          })}
        </div> : groupDates ? <div className={`grid x-grid x-discovery-grid ${styles.ticketList}`}>{visibleCards.map(cardFor)}</div> : <AnimatePresence mode="popLayout">
          {visible.map(([k, evs]) => (
            <motion.section key={k} className="x-day-group" layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="x-day-head">
                <h2>{relDay(evs[0].date, today)}{evs[0].day <= 1 && <span className="serif"> · {k}</span>}</h2>
                <span>{evs.length} event date{evs.length === 1 ? "" : "s"}</span>
              </div>
              <div className={`grid x-grid ${styles.ticketList}`}>{rankForTribes(evs, prefs.items).map(cardFor)}</div>
            </motion.section>
          ))}
        </AnimatePresence>
      ) : (
        <section className={styles.empty} aria-labelledby="explore-empty-title">
          <h2 id="explore-empty-title">{base.length
            ? solo ? `No matching solo plans in ${clubArchive ? "any city" : selected?.name ?? "your city"}.` : "No meetups match these filters."
            : `No upcoming meetups in ${clubArchive ? "the club" : selected?.name ?? "your city"} yet.`}</h2>
          <p>{q ? "Try fewer words or clear your search." : date || when !== "all" ? "Try a different date or browse all dates." : base.length ? "Remove a filter to see more plans." : clubArchive ? "New solo plans will appear here when available. You can suggest a plan too." : "Choose another city from the city menu or suggest a plan here."}</p>
          <div className={styles.actions}>
            {q && <button type="button" className="btn btn-white" onClick={() => setQ("")}>Clear search</button>}
            {(date || when !== "all") && <button type="button" className="btn btn-white" onClick={() => setWhen("all")}>Browse all dates</button>}
            {nFilters > (date || when !== "all" ? 1 : 0) ? <button type="button" className="btn btn-white" onClick={clearAll}>Clear all filters</button> : null}
            {!base.length && <><Link className="btn btn-white" href="/swipe/">Suggest a plan</Link><NotHost><Link className="btn btn-white" href="/host/">Host a meetup</Link></NotHost></>}
          </div>
        </section>
      )}
      {!catalogError && ready && view === "list" && !date && (groupDates && prefs.items.length ? personalisedCards.length > visibleCards.length : days.length > shownDays) && (
        <div className="more-row"><motion.button whileTap={{ scale: 0.95 }} className="btn btn-white" onClick={() => setShownDays((n) => n + 7)}>Show more plans</motion.button></div>
      )}
      {clubArchive && <PastSolo />}
      <FamiliarFaces />
    </div>
  );
}

function PastSolo() {
  const { rows, loading, error, reload } = useHostedMemories("all", true, true);
  const [limit, setLimit] = useState(8);
  return <section id="past-solo" className={filterStyles.history} aria-labelledby="past-solo-title">
    <h2 id="past-solo-title">Past Solo Meetups</h2>
    {error ? <div role="alert">{error} <button className="btn btn-white" onClick={reload}>Retry</button></div>
      : loading ? <p role="status">Loading past events…</p>
      : rows?.length ? <>
        <DiaryCards rows={rows.slice(0,limit)} showCommunityCovers />
        {rows.length > limit && <button className="btn btn-white" onClick={()=>setLimit(n=>n+8)}>More past events</button>}
      </> : <p>No past Solo meetups to show yet.</p>}
  </section>;
}

