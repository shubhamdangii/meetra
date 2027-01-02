"use client";
// Event library: every event as a card - real events from the database and the example plans.
// Admins: add a date (one-time or weekly), reschedule, change location, assign a host, switch Active / Inactive.
//         Nothing is ever deleted. Admin changes to live events are applied at once and logged (FYI to the other admin).
// Hosts:  add a date from any card (the team approves it).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { EventTypePicker } from "./EventBits";
import { burstFrom } from "./fx";
import { type AdminEvent, type AdminHost, type EventFormValue, type Repeat, AudiencePick, DayPartPick, EventHistory, RepeatPick, blankEvent, eventToForm, formToPayload, defaultBookingClose, repeatDates, validateEvent } from "./admin/Events";
import { SORT_ALL, SortBar, type SortF } from "./ui";
import { CITIES, Chip, Modal, cityName, fmtDT, toLocalInput, istMs, useAsk } from "./admin/shared";
import { CONFIG } from "@/lib/config";
import { CATEGORIES, TEMPLATES } from "@/lib/data";
import { TYPE_CONTENT } from "@/lib/type-content";
import { GIFT_SPORTS_TEMPLATES, GIFT_CITY_AREA } from "@/lib/gift-sports";
import { isCityScopedTemplate, templateIsAvailable } from "@/lib/template-cities";
import { EVENT_TYPES, TEMPLATE_TYPE, eventCoverPath, imgSrc } from "@/lib/events";
import { MAPS_HINT, isMapsUrl } from "@/lib/eventMedia";
import "./admin/events-premium.css";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export type LibEvent = AdminEvent & { is_active?: boolean };
type Card = {
  id: string; kind: "example" | "event"; title: string; city: string; area: string; emoji: string; image: string | null;
  sub: string; status?: string; active: boolean; ev?: LibEvent; form: EventFormValue; templateKey?: string;
  cat: string; aud: string; part: "day" | "night";
  limitedCities?: boolean;
  /** example plans: one card, one entry per city it runs in (area, price… can differ by city) */
  variants?: { city: string; area: string; form: EventFormValue }[];
};
type Tab = "active" | "inactive" | "waiting" | "past" | "live" | "hidden" | "drafts" | "over" | "cancelled" | "templates";
type Focus = null | "attention" | "nohost" | "requests" | "today" | "tomorrow";
const to24 = (label: string) => {
  const m = /(\d+)(?::(\d+))?\s*(am|pm)/i.exec(label || ""); if (!m) return "19:00";
  let h = +m[1] % 12; if (/pm/i.test(m[3])) h += 12; return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
};
const pad = (n: number) => String(n).padStart(2, "0");
/** "2026-11-29T22:00" → same time on the next day (an event that ends after midnight) */
const nextDay = (v: string) => { const d = new Date(v); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${v.slice(-5)}`; };
const fmtDay = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
/** "01-Dec-2026 10:00 AM" (India time) */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtFull = (s: string) => {
  const d = new Date(new Date(s).getTime() + 5.5 * 36e5);   // India time, read with the UTC getters (same on every browser)
  const h = d.getUTCHours(), h12 = h % 12 || 12;
  return `${String(d.getUTCDate()).padStart(2, "0")}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()} ${String(h12).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
/** "3h", "1h 30m", "45m", "2d 3h" */
const fmtDur = (a: string, b: string) => {
  const m = Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d ? `${d}d` : "", h ? `${h}h` : "", mm && !d ? `${mm}m` : ""].filter(Boolean).join(" ") || "0m";
};
const istYmd = (s: string | number) => new Date(new Date(s).getTime() + 5.5 * 36e5).toISOString().slice(0, 10);
type DateF = "any" | "today" | "upcoming" | "past" | "day" | "range";
type BulkResult = { active: boolean; changed: number; blocked: { id: number; title: string; starts_at: string; ends_at: string; booked: number; waiting: number }[]; failed: { id: number; title: string; error: string }[] };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const spring = { type: "spring", stiffness: 420, damping: 32 } as const;
const cats = (CATEGORIES as { id: string; label: string; icon: string }[]).filter((c) => c.id !== "all");
const catOk = (c: string) => (cats.some((x) => x.id === c) ? c : "other");

function templateDetails(blurb: string, category: string, title: string): string {
  const t = title.toLowerCase();
  const gear = /pickleball|padel|tennis|badminton/.test(t) ? "Wear court shoes; check racket or paddle rental with the venue." : /cricket|football|basketball|turf/.test(t) ? "Wear sports shoes and bring water; confirm shared equipment." : /run|walk|cycling|trek|trip|climb/.test(t) ? "Wear suitable shoes and bring water; check route and gear requirements." : /paint|craft|pottery|sketch|origami|candle/.test(t) ? "Confirm materials with the venue; wear clothes suitable for the activity." : /book|reading/.test(t) ? "Bring a book if relevant." : /music|karaoke|open mic|jam/.test(t) ? "Bring your instrument if you plan to play; confirm equipment." : category === "sports" || category === "fitness" ? "Bring water and suitable activewear; confirm equipment." : "";
  const clean = blurb.replace(/Paddles provided\.|One drink included\.|All materials included\.|Tastings included\.|Lunch included\./gi, "").replace(/with court and shuttles sorted/gi, "with court and shuttle arrangements to be confirmed").trim();
  return [clean, gear, category === "sports" || category === "fitness" ? "All skill levels welcome." : "", /separate/i.test(clean) ? "" : "Any venue, food or activity charges are payable separately if applicable."].filter(Boolean).join(" ");
}
function exampleCards(cityFilter: string | null, hidden: Set<string>): Card[] {
  const out: Card[] = [];
  // Named local routes/destinations must never be copied to another city.
  const local = new Set(["food-walk", "sunrise", "photo-walk", "night-sky-trip", "run-club"]);
  const portable = new Set(["photo-walk", "run-club"]);
  for (const t of TEMPLATES as any[]) {
  const type = TEMPLATE_TYPE[t.key] ?? "";
  const locked = local.has(t.key);
  // Running and photography also have a portable version, independent of the named routes.
  const modes = locked && portable.has(t.key) ? [true, false] : [locked];
  for (const fixed of modes) {
  const variants: NonNullable<Card["variants"]> = []; let img0: string | null = null;
  for (const city of Object.keys(CONFIG.cities)) {
    if (!templateIsAvailable(type, city) || (fixed && !t.cities?.[city])) continue;
    const ov = locked && !fixed ? {} : t.cities?.[city] ?? {};
    if (cityFilter && city !== cityFilter) continue;
    if (!CONFIG.cities[city]?.live) continue;
    const img = imgSrc(eventCoverPath(type, city, null, t.cat));
    img0 ??= img;
    const f = blankEvent(city);
    Object.assign(f, {
      title: ov.title || (fixed && t.key === "photo-walk" ? `${t.title} · ${ov.area}` : t.title), category: catOk(t.cat), area: ov.area ?? "", price: "0", price_type: "free",
      seats: "8", emoji: ov.emoji || t.emoji || "✨", blurb: templateDetails(ov.blurb || t.blurb || "", t.cat, ov.title || t.title), steps: (t.steps ?? []).join("\n"),
      tags: [...(t.tags ?? []), "Come solo"].join(", "), event_type: type, image_url: img && img.startsWith(BASE + "/") ? img.slice(BASE.length) : img ?? "",
      starts: "", ends: "", audience: t.key === "women-brunch" ? "women" : "mixed",
    });
    variants.push({ city, area: f.area, form: f });
  }
  if (!variants.length) continue;
  for (const group of fixed ? variants.map(v => [v]) : [variants]) {
    const v0 = group[0];
    const key = fixed ? `${t.key}:${v0.city}` : t.key;
    out.push({ id: `t:${key}`, kind: "example", title: v0.form.title, city: v0.city, area: v0.area, emoji: v0.form.emoji, image: img0, templateKey: key,
      sub: fixed ? "Local experience · fixed city" : t.days ? "Example plan · repeats weekly" : "Example plan · one-off", active: !hidden.has(t.key) && !hidden.has(key), form: v0.form, variants: group, limitedCities: fixed,
      cat: v0.form.category, aud: v0.form.audience, part: Number(to24(t.time).slice(0, 2)) < 17 ? "day" : "night" });
  }
  }
  }
  return out;
}
/** Local sports templates are separate from the public discovery catalog. */
function giftSportsCards(cityFilter: string | null, hidden: Set<string>): Card[] {
  const cities = Object.keys(CONFIG.cities).filter(city => CONFIG.cities[city]?.live && (!cityFilter || city === cityFilter));
  if (!cities.length) return [];
  return GIFT_SPORTS_TEMPLATES.flatMap(t => {
    const variants = cities.filter(city => templateIsAvailable(t.eventType, city)).map(city => {
      const f = blankEvent(city);
      Object.assign(f, {
        title: t.title, category: t.category, area: GIFT_CITY_AREA, address: "",
        price: "0", price_type: "free", seats: String(t.seats), emoji: t.emoji,
        blurb: templateDetails(t.blurb, t.category, t.title), steps: t.steps.join("\n"), tags: t.tags, event_type: t.eventType,
        image_url: t.image, starts: "", ends: "", audience: "mixed",
      });
      return { city, area: f.area, form: f };
    });
    const v = variants[0];
    if (!v) return [];
    return { id: "t:" + t.key, kind: "example", title: t.title, city: v.city, area: v.area,
      emoji: t.emoji, image: BASE + t.image, templateKey: t.key, sub: "Sports · one-off plan",
      active: !hidden.has(t.key), form: v.form, variants,
      cat: "sports", aud: "mixed", part: Number(t.time.slice(0, 2)) < 17 ? "day" : "night" };
  });
}
/** Every event type (a photo folder in public/images/events) that has no full example plan yet gets a simple card:
 *  name + photo, and "Add date" starts a new event of that type. Category is a best guess the admin can change. */
const TYPE_CAT: Record<string, string> = {
  "Acoustic Jam": "music", "Back-to-Back Draw": "art", "Bluff & Deal": "games", "Bollywood Charades": "games", "Book Swap": "books", "Bowling Bash": "sports",
  "Cake Painting": "art", "Candle Making": "workshop", "Chai & Poetry": "chai", "Chugli Club": "games", "City Scavenger Hunt": "outing", "Coffee Rave": "dance",
  "Cooking Club": "food", "Cycling Club": "fitness", "Escape Room": "games", "Fake Shaadi": "night", "Find Your Pair": "games", "GTA-Goat": "games",
  "Go-Karting Night": "sports", "Heritage Walk": "outing", "Hoop & Chill": "sports", "Hot Seat": "games", "Hot Takes Night": "games", "Human Bingo": "games",
  "Improv Comedy": "comedy", "Jenga Questions": "games", "Laser Tag": "sports", "Listening Party": "music", "Most Likely To": "games", "Movie Pitch": "film",
  "Murder Mystery": "games", "Mystery Dinner": "food", "Origami & Coffee": "workshop", "Potluck Picnic": "food", "Pottery & Chai": "art", "PowerPoint Night": "comedy",
  "Rage Room": "other", "Rock Climbing": "fitness", "Silent Reading": "books", "Sip & Paint": "art", "Spyfall": "games", "Supper Club": "food",
  "Techies Unwind": "tech", "Tote Painting": "art", "Turf Showdown": "sports", "Two Truths, Lie": "games", "UNO Chaos": "games", "Undercover": "games",
  "Volunteer Drive": "volunteer", "Wavelength": "games", "Whose Story": "games",
};
function typeCards(cityFilter: string | null, hidden: Set<string>): Card[] {
  const covered = new Set(Object.values(TEMPLATE_TYPE));
  const cities = Object.keys(CONFIG.cities).filter((c) => CONFIG.cities[c]?.live && (!cityFilter || c === cityFilter));
  if (!cities.length) return [];
  return EVENT_TYPES.filter((t) => !covered.has(t) && !GIFT_SPORTS_TEMPLATES.some(s => s.eventType === t)).flatMap((t) => {
    const variants = cities.filter(city => templateIsAvailable(t, city)).map((city) => {
      const f = blankEvent(city);
      const content = TYPE_CONTENT[t];
      const img = imgSrc(eventCoverPath(t, city, null, TYPE_CAT[t]));
      Object.assign(f, { title: t, category: catOk(TYPE_CAT[t] ?? "other"), other: catOk(TYPE_CAT[t] ?? "other")==="other" ? "Recreation" : "", price: "0", price_type: "free", event_type: t, starts: "", ends: "", emoji: "✨",
        blurb: templateDetails(content?.blurb ?? "", TYPE_CAT[t] ?? "", t), steps: content?.steps.join("\n") ?? "", tags: content?.tags ?? "",
        image_url: img && img.startsWith(BASE + "/") ? img.slice(BASE.length) : img ?? "" });
      return { city, area: "", form: f };
    });
    if (!variants.length) return [];
    const key = `type:${t}`;
    return { id: `y:${t}`, kind: "example" as const, title: t, city: variants[0].city, area: "", emoji: "✨", image: imgSrc(variants[0].form.image_url), templateKey: key,
      sub: "Event type · one-off plan", active: !hidden.has(key), form: variants[0].form, variants, cat: variants[0].form.category, aud: "mixed", part: "night" as const };
  });
}
function eventCard(e: LibEvent): Card {
  return { id: `e:${e.id}`, kind: "event", title: e.title, city: e.city_slug, area: e.area, emoji: e.emoji, ev: e,
    image: imgSrc(eventCoverPath(e.event_type, e.city_slug, e.image_url, e.category, e.title)), sub: fmtDT(e.starts_at), status: e.display_status,
    active: e.is_active !== false, form: eventToForm(e as LibEvent & Record<string, unknown>),
    cat: e.category, aud: e.audience ?? "mixed", part: (e.day_part as "day" | "night" | null) || (new Date(e.starts_at).getHours() < 17 ? "day" : "night") };
}
/** Admin: one status per event, the same words everywhere.
 *  Live = on the website now · Hidden = switched off · Draft = not published yet · Over = already ended · Cancelled. Example plans = Templates. */
const adminTab = (c: Card): Tab => {
  if (c.kind === "example") return "templates";
  const e = c.ev!;
  if (e.status === "cancelled" || e.display_status === "cancelled") return "cancelled";
  if (new Date(e.ends_at).getTime() <= Date.now() || e.display_status === "completed") return "over";
  if (e.status === "draft" || e.status === "pending") return "drafts";
  return c.active ? "live" : "hidden";
};
const PILL: Partial<Record<Tab, string>> = { live: "🟢 Live", hidden: "⏸ Hidden", drafts: "📝 Draft", over: "🏁 Completed", cancelled: "✕ Cancelled" };
const fmtTime = (s: string) => fmtFull(s).slice(12);
const dayLabel = (ymd: string) => {
  const now = Date.now(), today = istYmd(now), tom = istYmd(now + 864e5);
  const d = new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  return ymd === today ? `Today · ${d}` : ymd === tom ? `Tomorrow · ${d}` : d;
};
const tabOf = (c: Card): Tab => {
  if (c.kind === "example") return c.active ? "active" : "inactive";
  const s = c.ev!.display_status;
  if (s === "draft" || s === "pending" || c.ev!.status === "draft" || c.ev!.status === "pending") return "waiting";
  if (s === "completed" || s === "cancelled") return "past";
  return c.active ? "active" : "inactive";
};

export type DashboardEventScope = {
  kind: "Live events" | "Upcoming" | "Completed" | "Live events without a host";
  city: string; from: string; to: string;
};

const PAGE_SIZES = [5, 10, 20] as const;
function EventPages({ page, total, change, position, busy }: { page: number; total: number; change: (page: number) => void; busy: boolean; position: "top" | "bottom" }) {
  const numbers = [...new Set([1, page - 1, page, page + 1, total].filter(n => n >= 1 && n <= total))].sort((a, b) => a - b);
  return <nav className="events-page-nav" aria-label={"Event pages (" + position + ")"}>
    <button type="button" aria-label="Previous page" disabled={busy || page === 1} onClick={() => change(page - 1)}>‹</button>
    <div className="events-page-numbers">{numbers.map((n, i) => <span key={n}>{i > 0 && n - numbers[i - 1] > 1 && <span className="events-page-gap" aria-hidden="true">…</span>}<button type="button" aria-label={"Page " + n} disabled={busy} aria-current={page === n ? "page" : undefined} onClick={() => change(n)}>{n}</button></span>)}</div>
    <label className="events-page-jump"><span className="events-page-sr">Jump to page</span><select aria-label="Jump to page" disabled={busy} value={page} onChange={e => change(Number(e.target.value))}>{Array.from({ length: total }, (_, i) => <option key={i + 1} value={i + 1}>Page {i + 1} of {total}</option>)}</select></label>
    <button type="button" aria-label="Next page" disabled={busy || page === total} onClick={() => change(page + 1)}>›</button>
  </nav>;
}

export function EventLibrary({ mode, events, dashboardScope, clearScope, hosts = [], city: lockCity, onChange, goApprovals, onEdit, onCreateNew, onOpen, onCustomize, onHostCreated, newTick = 0 }: {
  dashboardScope?: DashboardEventScope; clearScope?: () => void;
  mode: "admin" | "host"; events: LibEvent[] | null; hosts?: AdminHost[]; city?: string; onChange?: () => void;
  goApprovals?: (req?: string) => void; onEdit?: (e: LibEvent, mode: "draft" | "change") => void; onCreateNew?: () => void; onCustomize?: (f: EventFormValue, repeat: Repeat) => void; onOpen?: (e: LibEvent) => void; onHostCreated?: () => void; newTick?: number;
}) {
  const auth = useAuth(); const { toast, confirm, hiddenKeys, reloadHidden, reloadCustom } = useApp();
  const { ask, ui } = useAsk();
  const admin = mode === "admin";
  const [q, setQ] = useState(""); const [tab, setTab] = useState<Tab>(mode === "admin" ? "live" : "templates");
  const [focus, setFocus] = useState<Focus>(null); const [showF, setShowF] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [pageSize, setPageSize] = useState<number>(10);
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const listHead = useRef<HTMLDivElement>(null);
  const [city, setCity] = useState(lockCity ?? "");
  const [add, setAdd] = useState<{ card: Card; f: EventFormValue; date: string; rep: Repeat } | null>(null);
  const [sort, setSort] = useState<SortF>(SORT_ALL);
  const [dateF, setDateF] = useState<DateF>("any"); const [day, setDay] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set()); const [bulk, setBulk] = useState<BulkResult | null>(null);
  const [histFor, setHistFor] = useState<LibEvent | null>(null);
  const [chooser, setChooser] = useState(false);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  // A fast double click runs the handler twice before "busy" disables the button, so lock it right away.
  const sending = useRef(false);
  useEffect(() => {
    if (!newTick) return;
    let requested = "";
    try { requested = sessionStorage.getItem("minglos-discover-create") ?? ""; sessionStorage.removeItem("minglos-discover-create"); } catch {}
    if (requested) { setQ(requested.slice(0,120)); setTab("templates"); setChooser(false); if (mode === "admin") { setFocus(null); setDateF("any"); setDay(""); setFrom(""); setTo(""); setSort(SORT_ALL); setSelecting(false); setSel(new Set()); } }
    else setChooser(true);
  }, [newTick, mode]);
  // quick changes on a live event: just the time, or just the place (full form stays one tap away)
  const [quick, setQuick] = useState<{ e: LibEvent; kind: "time" | "place"; date: string; st: string; en: string; area: string; maps: string; landmark: string; meet: string; address: string; note: string } | null>(null);
  const [qErr, setQErr] = useState("");
  const [hostFor, setHostFor] = useState<LibEvent | null>(null);
  const [hostQuery, setHostQuery] = useState("");
  const [cancelResult, setCancelResult] = useState<{ submitted: number; failures: { title: string; message: string }[] } | null>(null);

  const all = useMemo(() => {
    const cf = lockCity ?? (city || null);
    return [...(events ?? []).filter((e) => !cf || e.city_slug === cf).map(eventCard), ...exampleCards(cf, hiddenKeys), ...typeCards(cf, hiddenKeys), ...giftSportsCards(cf, hiddenKeys)]
      .sort((a, b) => (a.kind === "example" && b.kind === "example" ? a.title.localeCompare(b.title) : 0));
  }, [events, hiddenKeys, city, lockCity]);
  /** Active dates of every event with the same title in the same city, so each card can say "Active on 17 Jan, also 24 Jan". */
  const activeDays = useMemo(() => {
    const m = new Map<string, { id: number; at: string }[]>();
    for (const e of events ?? []) {
      if (e.is_active === false || e.status !== "approved" || e.display_status !== "active") continue;
      const k = `${e.city_slug}|${e.title}`; m.set(k, [...(m.get(k) ?? []), { id: e.id, at: e.starts_at }]);
    }
    for (const v of m.values()) v.sort((a, b) => a.at.localeCompare(b.at));
    return m;
  }, [events]);
  const tabFor = admin ? adminTab : (c: Card) => c.kind === "example" && c.active ? "templates" : tabOf(c);
  const counts = useMemo(() => all.reduce((m, c) => { const t = tabFor(c); m[t] = (m[t] ?? 0) + 1; return m; }, {} as Record<Tab, number>), [all]); // eslint-disable-line react-hooks/exhaustive-deps
  // Needs attention (admin): what to act on today, each one tap away
  const attn = useMemo(() => {
    const live = all.filter((c) => adminTab(c) === "live").map((c) => c.ev!);
    const now = Date.now(), today = istYmd(now), tom = istYmd(now + 864e5);
    return { total: live.filter((e) => !e.host_id || e.pending > 0).length, nohost: live.filter((e) => !e.host_id).length, requests: live.filter((e) => e.pending > 0).length,
      today: live.filter((e) => istYmd(e.starts_at) === today).length, tomorrow: live.filter((e) => istYmd(e.starts_at) === tom).length,
      drafts: all.filter((c) => adminTab(c) === "drafts").length };
  }, [all]);
  const focusOk = (c: Card) => {
    if (!focus || !c.ev) return !focus;
    const e = c.ev, now = Date.now();
    if (focus === "attention") return !e.host_id || e.pending > 0;
    if (focus === "nohost") return !e.host_id;
    if (focus === "requests") return e.pending > 0;
    return istYmd(e.starts_at) === istYmd(focus === "today" ? now : now + 864e5);
  };
  const nF = (sort.cat !== "all" ? 1 : 0) + (sort.aud !== "all" ? 1 : 0) + (sort.part !== "all" ? 1 : 0) + (dateF !== "any" ? 1 : 0);
  const sortOk = (c: Card) => (sort.cat === "all" || c.cat === sort.cat) && (sort.aud === "all" || c.aud === sort.aud) && (sort.part === "all" || c.part === sort.part);
  // date filter: example plans have no date, so any date filter shows real events only
  const dateOk = (c: Card) => {
    if (dateF === "any") return true;
    const e = c.ev; if (!e) return false;
    const d = istYmd(e.starts_at), now = Date.now();
    if (dateF === "today") return d === istYmd(now);
    if (dateF === "upcoming") return new Date(e.starts_at).getTime() >= now;
    if (dateF === "past") return new Date(e.ends_at).getTime() < now;
    if (dateF === "day") return !day || d === day;
    return (!from || d >= from) && (!to || d <= to);
  };
  // always in date order: nearest upcoming first (newest first on the Past tab); example plans (no date) after the events
  const inView = (c: Card) => {
    if (!dashboardScope) return tabFor(c) === tab;
    const e = c.ev;
    if (!e || (dashboardScope.city && e.city_slug !== dashboardScope.city)) return false;
    const day = istYmd(e.starts_at);
    if (day < dashboardScope.from || day > dashboardScope.to) return false;
    if (dashboardScope.kind === "Completed") return e.display_status === "completed";
    if (e.display_status !== "active" || e.is_active === false) return false;
    if (dashboardScope.kind === "Upcoming") return Date.parse(e.starts_at) > Date.now();
    return dashboardScope.kind !== "Live events without a host" || e.host_id === null;
  };
  const cards = all.filter((c) => inView(c) && (tab==="templates" || (focusOk(c) && sortOk(c) && dateOk(c))) && (!q || `${c.title} ${c.area} ${c.sub} ${(c.variants ?? []).map((v) => `${v.area} ${cityName(v.city)}`).join(" ")}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => !a.ev || !b.ev ? (a.ev ? -1 : b.ev ? 1 : 0) : (tab === "past" || tab === "over" || tab === "cancelled" || dashboardScope?.kind === "Completed" ? -1 : 1) * a.ev.starts_at.localeCompare(b.ev.starts_at));
  // Filter/sort the complete result first. Only admins page the rendered list.
  const pageKey = JSON.stringify([tab, focus, q, city, lockCity, sort, dateF, day, from, to, dashboardScope, pageSize, newTick]);
  const pageCount = Math.max(1, Math.ceil(cards.length / pageSize));
  const page = admin && pageState.key === pageKey ? Math.min(pageState.page, pageCount) : 1;
  const pageStart = (page - 1) * pageSize;
  const shown = admin ? cards.slice(pageStart, pageStart + pageSize) : cards;
  // Synchronize resets and a shrinking result set; don't resurrect previously selected pages.
  useEffect(() => {
    if (!admin) return;
    if (pageState.key !== pageKey || pageState.page !== page) {
      setPageState({ key: pageKey, page });
      setSel(new Set());
    }
  }, [admin, pageKey, page, pageState.key, pageState.page]);
  const changePage = (next: number) => {
    const target = Math.min(pageCount, Math.max(1, next));
    if (target === page || busy || sending.current) return;
    setPageState({ key: pageKey, page: target });
    setSel(new Set());
    requestAnimationFrame(() => { listHead.current?.scrollIntoView({ block: "start", behavior: "instant" }); listHead.current?.focus({ preventScroll: true }); });
  };
  // admin rows grouped by day (India time)
  const days = useMemo(() => { const m: [string, Card[]][] = []; for (const c of shown) { if (!c.ev) continue; const d = istYmd(c.ev.starts_at); const last = m[m.length - 1]; if (last && last[0] === d) last[1].push(c); else m.push([d, [c]]); } return m; }, [shown]);
  // bulk Active / Inactive: real events that have the switch
  const switchable = (c: Card) => admin && !!c.ev && c.ev.status === "approved" && !c.ev.pending_req && ["live", "hidden"].includes(adminTab(c));
  const pickable = shown.filter(switchable).map((c) => c.ev!.id);
  const chosen = pageState.key === pageKey && pageState.page === page ? pickable.filter(id => sel.has(id)) : [];
  const allPicked = pickable.length > 0 && chosen.length === pickable.length;
  useEffect(() => { setSel((s) => { const keep = new Set([...s].filter((id) => pickable.includes(id))); return keep.size === s.size ? s : keep; }); }, [pickable.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const TABS: [Tab, string][] = admin ? [["live", "Live"], ["drafts", "Drafts"], ["over", "Past"]] : [["active", "Events"], ["inactive", "Hidden"], ["waiting", "Waiting"], ["past", "Past"]];
  const clearDate = () => { setDateF("any"); setDay(""); setFrom(""); setTo(""); };
  const clearFilters = () => { setSelecting(false); setSel(new Set()); setQ(""); setCity(lockCity ?? ""); setSort(SORT_ALL); clearDate(); setFocus(null); };
  const openTab = (t: Tab) => { setTab(t); setFocus(null); setSelecting(false); setSel(new Set()); if (t === "templates") {clearDate();setQ("");setSort(SORT_ALL);} };
  const goFocus = (f: Focus) => { setTab("live"); setSelecting(false); setSel(new Set()); setFocus((x) => (x === f ? null : f)); };
  const isTemplates = tab === "templates" && !dashboardScope;
  const selectedOther = tab === "hidden" || tab === "cancelled";

  const closeMenu = (ev: React.MouseEvent) => { const d = (ev.currentTarget as HTMLElement).closest("details"); if (d) d.open = false; };
  useEffect(() => {
    if (!admin) return;
    const closeAll = (keep?: Element | null) => document.querySelectorAll<HTMLDetailsElement>("details.ev-more[open]").forEach((d) => { if (d !== keep) d.open = false; });
    const down = (e: PointerEvent) => closeAll((e.target as Element | null)?.closest?.("details.ev-more"));
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") closeAll(); };
    document.addEventListener("pointerdown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [admin]);

  /** Add a date in another city: copy that city's version of the plan (area, price…), keep the date and time already picked. */
  function pickCity(c: string) {
    if (!add || add.f.city_slug === c || !templateIsAvailable(add.card.form?.event_type ?? "", c) || (add.card.limitedCities && !add.card.variants?.some(v => v.city === c))) return;
    const v = add.card.variants?.find((x) => x.city === c);
    setAdd({ ...add, f: v ? { ...v.form, category: add.f.category, other: add.f.other, event_type: add.f.event_type, image_url: add.f.image_url, price: add.f.price, price_type: add.f.price_type, starts: add.f.starts, ends: add.f.ends, closes: add.f.closes, city_slug: c, host_id: "", maps_url: "", address: v.form.address, meeting_point: "", landmark: "", seats: add.f.seats, audience: add.f.audience, blurb: add.f.blurb, steps: add.f.steps } : { ...add.f, city_slug: c, host_id: "", maps_url: "", address: "", area: "", meeting_point: "", landmark: "" } });
  }
  function openAdd(card: Card) {
    const want = lockCity ?? (city || null);
    const f = { ...((want && card.variants?.find((v) => v.city === want)?.form) || card.form) };
    const form = { ...f, city_slug: lockCity ?? f.city_slug ?? card.city, starts: "", ends: "", closes: "", host_id: admin ? f.host_id : "", maps_url: f.maps_url ?? "" };
    const repeat = { days: [], weeks: 4 };
    setErr(""); setChooser(false);
    if (!admin && onCustomize) { onCustomize(form, repeat); return; }
    setAdd({ card, date: "", rep: repeat, f: form });
  }
  const setF = (patch: Partial<EventFormValue>) => add && setAdd({ ...add, f: { ...add.f, ...patch } });
  const setWhen = (date: string, st: string, en: string) => add && setAdd({ ...add, date, f: { ...add.f, starts: st ? `${date}T${st}` : "", ends: en ? `${date}T${en}` : "", closes: "" } });

  async function create(ev: React.MouseEvent<HTMLButtonElement>) {
    if (document.querySelector('.adm-modal[data-open="true"] [data-cover-uploading="true"]')) { setErr("Wait for the cover upload to finish."); return; }
    if (!add || !auth.client) return;
    if (add.card.limitedCities && !add.card.variants?.some(v => v.city === add.f.city_slug && v.area === add.f.area)) return setErr("This local experience is tied to its original city and area.");
    if (admin && !CITIES.includes(add.f.city_slug)) return setErr("Choose an active city.");
    if (!templateIsAvailable(add.f.event_type, add.f.city_slug)) return setErr("Choose an event type available in this city.");
    const st = add.f.starts.slice(-5), en = add.f.ends.slice(-5);
    if (!add.date || !st || !en || st === en) return setErr("Choose the date and distinct start/end times.");
    const dates = repeatDates(add.date, add.rep).map((ymd) => ({ ...add.f, starts: `${ymd}T${st}`, ends: en < st ? nextDay(`${ymd}T${en}`) : `${ymd}T${en}`, closes: add.f.closes ? toLocalInput(new Date(istMs(add.f.closes) + Date.parse(ymd) - Date.parse(add.date)).toISOString()) : "" }));
    if (dates.length > 40) return setErr("That's more than 40 dates. Pick fewer days or weeks.");
    for (const d of dates) { const p = validateEvent(d, { publish: true }); if (p) return setErr(p); }
    if (sending.current) return;
    sending.current = true;
    try {
    setErr(""); setBusy(true);
    const btn = ev.currentTarget; const sent: string[] = [];
    for (const d of dates) {
      const payload = formToPayload(d);
      const id = await auth.client.rpc(admin ? "admin_save_event_draft" : "host_save_event_draft", { p_id: null, p_payload: payload });
      if (id.error) { setBusy(false); if(sent.length){toast(`${sent.length} dates sent. Check My events before retrying.`); setAdd(null);} else setErr(id.error.message); onChange?.(); return; }
      const no = admin
        ? await auth.client.rpc("admin_submit_request", { p_entity: "event", p_action: "create", p_target: id.data, p_payload: null, p_note: `Added from the Event library (${add.card.title}${dates.length > 1 ? `, ${dates.length} dates` : ""})` })
        : await auth.client.rpc("host_submit_event", { p_id: id.data, p_note: null });
      if (no.error) { setBusy(false); toast(`Draft saved but submission failed. Check the saved draft before retrying. ${no.error.message}`); setAdd(null); onChange?.(); return; }
      sent.push(String(no.data));
    }
    setBusy(false);
    burstFrom(btn, ["🎉", "✨", "📅"], 12);
    toast(sent.length > 1 ? `${sent.length} dates sent ✓ (${sent[0]}…${sent[sent.length - 1]})` : `${sent[0]} ${admin ? "is live now ✓" : "sent ✓ The team checks it"}`);
    setAdd(null); onChange?.(); if (!admin) onHostCreated?.();
    } catch { setErr("Could not finish saving. Check My events for drafts before retrying."); onChange?.(); } finally { sending.current = false; setBusy(false); }
  }

  async function toggle(card: Card) {
    if (!auth.client) return;
    const on = !card.active;
    if (card.kind === "example") {
      if (!on && !(await confirm({ title: `Set "${card.title}" inactive?`, body: "Every date of this example plan is hidden from the website and takes no requests. You can set it active again any time.", ok: "Set inactive" }))) return;
      const { error } = await auth.client.rpc("admin_hide_template", { p_key: card.templateKey, p_hide: !on });
      if (error) return toast("⚠️ " + error.message);
      toast(on ? "Active again ✓" : "Set inactive ✓"); reloadHidden(); return;
    }
    await setActive([card.ev!.id], on, `"${card.title}"`);
  }

  /** Switch one or many events. Events with any booking (confirmed or waiting) are never switched off: they are listed instead. */
  async function setActive(ids: number[], on: boolean, what: string) {
    if (!auth.client || !ids.length || sending.current) return;
    sending.current = true;
    const reason = on ? "" : await ask(`Set ${what} inactive?`, "Why? (shown in the activity log). Events with bookings are skipped.", { ok: "Set inactive" });
    if (reason === null) { sending.current = false; return; }
    setBusy(true);
    const { data, error } = await auth.client.rpc("admin_bulk_set_active", { p_ids: ids, p_active: on, p_reason: reason || null }).then((r) => r, (e: Error) => ({ data: null, error: e }));
    sending.current = false; setBusy(false);
    onChange?.(); reloadCustom();   // always show fresh data after the action, even if part of it failed
    if (error) return toast("⚠️ " + error.message);
    const r = data as { changed: number[]; blocked: BulkResult["blocked"]; failed: BulkResult["failed"] };
    setSel(new Set());
    if (r.changed.length) toast(`${r.changed.length} ${r.changed.length === 1 ? "event" : "events"} ${on ? "active again ✓" : "set inactive ✓"}`);
    if (r.blocked.length || r.failed.length) setBulk({ active: on, changed: r.changed.length, blocked: r.blocked, failed: r.failed });
  }

  async function cancelSelected(ids: number[]) {
    if (!auth.client || !admin || sending.current || !ids.length) return;
    const client = auth.client;
    const selected = shown.filter(c => switchable(c) && ids.includes(c.ev!.id)).map(c => c.ev!);
    if (!selected.length) return;
    sending.current = true;
    setBusy(true);
    try {
      const booked = selected.reduce((n, e) => n + e.confirmed, 0);
      const reason = await ask(`Cancel ${selected.length} selected events?`, `This cancels the selected events, not just hides them. ${booked} confirmed seats are affected. Review bookings and any refunds. Enter a reason guests may see`, { required: true, ok: "Cancel selected events" });
      if (reason === null) return;
      let submitted = 0;
      const failures: { title: string; message: string }[] = [];
      for (const e of selected) {
        try {
          const { data, error } = await client.rpc("admin_submit_request", { p_entity: "event", p_action: "cancel", p_target: e.id, p_payload: { reason }, p_note: reason });
          if (error || !data) failures.push({ title: e.title, message: error?.message ?? "Cancellation not confirmed" });
          else submitted++;
        } catch { failures.push({ title: e.title, message: "Could not confirm cancellation; refresh before retrying." }); }
      }
      setSel(new Set());
      setCancelResult({ submitted, failures });
      onChange?.(); reloadCustom();
    } finally { sending.current = false; setBusy(false); }
  }

  function openHost(e: LibEvent) { setHostQuery(""); setHostFor(e); }
  async function assignHost(e: LibEvent, hostId: string) {
    if (!auth.client || sending.current || String(e.host_id ?? "") === hostId) return;
    const h = hosts.find(h => String(h.id) === hostId && h.status === "active" && h.city_slug === e.city_slug);
    if (hostId && !h) return;
    sending.current = true; setBusy(true);
    try {
      const { data, error } = await auth.client.rpc("admin_submit_request", { p_entity: "event", p_action: "update", p_target: e.id, p_payload: { host_id: hostId ? Number(hostId) : null }, p_note: `Assign host: ${h?.name ?? "no host yet"}` });
      if (error || !data) return toast("⚠️ " + (error?.message ?? "Assignment not confirmed"));
      toast("Host update submitted ✓"); setHostFor(null); onChange?.(); reloadCustom();
    } catch { toast("Could not confirm the host update. Refresh before retrying."); }
    finally { sending.current = false; setBusy(false); }
  }

  function openQuick(e: LibEvent, kind: "time" | "place") {
    const s = toLocalInput(e.starts_at), en = toLocalInput(e.ends_at);
    setQErr(""); setQuick({ e, kind, date: s.slice(0, 10), st: s.slice(11, 16), en: en.slice(11, 16), area: e.area ?? "", maps: e.maps_url ?? "", landmark: e.landmark ?? "", meet: e.meeting_point ?? "", address: e.address ?? "", note: "" });
  }
  async function sendQuick() {
    if (!quick || !auth.client) return;
    const base = eventToForm(quick.e as LibEvent & Record<string, unknown>);
    let f: EventFormValue;
    if (quick.kind === "time") {
      const starts = `${quick.date}T${quick.st}`; let ends = `${quick.date}T${quick.en}`; if (quick.en <= quick.st) ends = nextDay(ends);
      f = { ...base, starts, ends, closes: "" };
    } else f = { ...base, area: quick.area, maps_url: quick.maps, landmark: quick.landmark, meeting_point: quick.meet, address: quick.address };
    const problem = validateEvent(f, { original: base }); if (problem) return setQErr(problem);
    const p = formToPayload(f);
    let diff: Record<string, unknown>;
    if (quick.kind === "time") {
      const s = new Date(p.starts_at as string).getTime(), en = new Date(p.ends_at as string).getTime();
      if (s === new Date(quick.e.starts_at).getTime() && en === new Date(quick.e.ends_at).getTime()) return setQErr("Pick a new date or time first.");
      diff = { starts_at: p.starts_at, ends_at: p.ends_at, booking_closes_at: p.booking_closes_at };
    } else {
      const same = (a: unknown, b: unknown) => (a ?? "") === (b ?? "");
      if (same(p.area, quick.e.area) && same(p.maps_url, quick.e.maps_url) && same(p.landmark, quick.e.landmark) && same(p.meeting_point, quick.e.meeting_point) && same(p.address, quick.e.address)) return setQErr("Change something first.");
      diff = { area: p.area, maps_url: p.maps_url, landmark: p.landmark, meeting_point: p.meeting_point, address: p.address };
    }
    if (sending.current) return;
    sending.current = true;
    setQErr(""); setBusy(true);
    const note = quick.note.trim() || (quick.kind === "time" ? `Reschedule to ${fmtDT(p.starts_at as string)}` : `New location: ${p.area}`);
    const { data, error } = await auth.client.rpc("admin_submit_request", { p_entity: "event", p_action: "update", p_target: quick.e.id, p_payload: diff, p_note: note }).then((r) => r, (e: Error) => ({ data: null, error: e }));
    sending.current = false; setBusy(false);
    if (error) return setQErr(error.message);
    toast(`${data} done ✓ Live now`); setQuick(null); onChange?.();
  }

  const startT = add?.f.starts.slice(-5) ?? "", endT = add?.f.ends.slice(-5) ?? "";
  const addHosts = hosts.filter((h) => h.status === "active" && h.city_slug === add?.f.city_slug);
  return (
    <section className={"lib" + (admin ? " events-v2" : "")} id="event-library">
      <div className="lib-head">
        <div><b>{admin ? "Manage your events" : "Event library"}</b><small>{admin ? "Find a plan, check its seats and manage the next steps." : "Choose a template or reuse an event."}</small></div>
        {!dashboardScope && <button className="btn btn-sun btn-sm events-v2-create" onClick={() => setChooser(true)}>＋ New event</button>}
      </div>
      {admin && !dashboardScope && events !== null && <div className="events-v2-overview" aria-label="Event overview">
        <button type="button" aria-pressed={tab === "live" && !focus} onClick={() => openTab("live")}><span>Live events</span><b>{counts.live ?? 0}</b><small>On the website</small></button>
        <button type="button" aria-pressed={tab === "drafts"} onClick={() => openTab("drafts")}><span>Drafts</span><b>{counts.drafts ?? 0}</b><small>Not published</small></button>
        <button type="button" className={attn.total ? "attention" : ""} aria-pressed={focus === "attention"} onClick={() => goFocus("attention")}><span>Needs attention</span><b>{attn.total}</b><small>Host or seat requests</small></button>
        <button type="button" aria-pressed={tab === "over"} onClick={() => openTab("over")}><span>Completed</span><b>{counts.over ?? 0}</b><small>Past events</small></button>
      </div>}
      <div className="lib-bar events-v2-search">
        <input className="adm-search" placeholder={isTemplates ? "Search templates…" : "Search events…"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search events" />
        {!lockCity && !dashboardScope && <select className="select" value={city} onChange={(e) => setCity(e.target.value)} aria-label="City"><option value="">All cities</option>{CITIES.map((c) => <option key={c} value={c}>{cityName(c)}</option>)}</select>}
        {admin && !dashboardScope && <button type="button" className={"btn btn-white btn-sm ev-filter-btn" + (nF ? " on" : "")} aria-expanded={showF} aria-controls="event-advanced-filters" onClick={() => setShowF((v) => !v)}>Filters{nF ? " (" + nF + ")" : ""} {showF ? "▴" : "▾"}</button>}
      </div>
      {dashboardScope && <p className="ev-focus"><strong>{dashboardScope.kind}</strong> · {dashboardScope.city ? cityName(dashboardScope.city) : "All cities"} · {dayLabel(dashboardScope.from)}{dashboardScope.from !== dashboardScope.to && ` to ${dayLabel(dashboardScope.to)}`} · {events ? cards.length : "…"} shown · <button type="button" className="adm-link" onClick={clearScope}>Show all events</button></p>}
      {(!admin || showF) && <div id={admin ? "event-advanced-filters" : undefined} className={admin ? "events-v2-filters" : "lib-host-neutral"}>
      <SortBar v={sort} onChange={setSort} id={"lib-" + mode} />
      {!isTemplates && <div className="lib-bar lib-dates">
        <select className="select" value={dateF} onChange={(e) => setDateF(e.target.value as DateF)} aria-label="Date">
          <option value="any">Any date</option><option value="today">Today</option><option value="upcoming">Upcoming</option><option value="past">Past</option>
          <option value="day">Pick a date…</option><option value="range">Date range…</option></select>
        {dateF === "day" && <input type="date" className="select" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" />}
        {dateF === "range" && <><input type="date" className="select" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" className="select" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" /></>}
        {dateF !== "any" && <button type="button" className="btn btn-white btn-sm" onClick={clearDate}>Clear date</button>}
      </div>}
      {admin && <button type="button" className="btn btn-white btn-sm" onClick={clearFilters}>Reset filters</button>}
      </div>}
      {admin && !dashboardScope && !isTemplates && (showF || !!focus) && (
        <div className="ev-attn" aria-label="Needs attention">
          {attn.nohost > 0 && <button type="button" className={`ev-chip warn${focus === "nohost" ? " on" : ""}`} onClick={() => goFocus("nohost")}>🎙️ <b>{attn.nohost}</b> live without a host</button>}
          {attn.requests > 0 && <button type="button" className={`ev-chip warn${focus === "requests" ? " on" : ""}`} onClick={() => goFocus("requests")}>🎟 <b>{attn.requests}</b> with seat requests waiting</button>}
          {attn.drafts > 0 && <button type="button" className="ev-chip" onClick={() => openTab("drafts")}>📝 <b>{attn.drafts}</b> {attn.drafts === 1 ? "draft" : "drafts"} to publish</button>}
          {attn.today > 0 && <button type="button" className={`ev-chip${focus === "today" ? " on" : ""}`} onClick={() => goFocus("today")}>📅 <b>{attn.today}</b> today</button>}
          {attn.tomorrow > 0 && <button type="button" className={`ev-chip${focus === "tomorrow" ? " on" : ""}`} onClick={() => goFocus("tomorrow")}>📅 <b>{attn.tomorrow}</b> tomorrow</button>}
          {!attn.nohost && !attn.requests && !attn.drafts && <span className="ev-ok">✓ Nothing needs you right now</span>}
        </div>
      )}
      {!dashboardScope && <div className={admin ? "events-v2-status" : "lib-host-neutral"}>
        <div className="lib-tabs" role="tablist" aria-label="Event status">{TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => openTab(k)}>
            {tab === k && <motion.span layoutId={"lib-tab-" + mode} className="lib-tab-bg" transition={spring} />}
            <span className="lib-tab-l">{l} <small>{events === null ? "…" : counts[k] ?? 0}</small></span>
          </button>))}
          <button type="button" role="tab" data-templates="true" aria-selected={isTemplates} className={isTemplates ? "on" : ""} onClick={() => openTab("templates")}><span className="lib-tab-l">Templates <small>{all.filter(c=>tabFor(c)==="templates").length}</small></span></button>
        </div>
        {admin && <select className="select events-v2-more-status" aria-label="More event statuses" value={selectedOther ? tab : ""} onChange={e => { if (e.target.value) openTab(e.target.value as Tab); else openTab("live"); }}>
          <option value="">More statuses</option><option value="hidden">Hidden ({events === null ? "…" : counts.hidden ?? 0})</option><option value="cancelled">Cancelled ({events === null ? "…" : counts.cancelled ?? 0})</option>
        </select>}
      </div>}
      {focus && <p className="ev-focus">Showing live events {focus === "attention" ? "needing attention" : focus === "nohost" ? "without a host" : focus === "requests" ? "with seat requests waiting" : focus === "today" ? "today" : "tomorrow"} · <button type="button" className="adm-link" onClick={() => setFocus(null)}>show all</button></p>}
      {admin && events !== null && <div className="events-v2-listhead events-page-anchor" ref={listHead} tabIndex={-1}>
        <div><b>{isTemplates ? "Event templates" : dashboardScope ? dashboardScope.kind : tab === "live" ? "Live events" : tab === "drafts" ? "Draft events" : tab === "over" ? "Completed events" : tab === "hidden" ? "Hidden events" : "Cancelled events"}</b><small aria-live="polite">{cards.length ? "Showing " + (pageStart + 1) + "–" + (pageStart + shown.length) + " of " + cards.length : "Showing 0 of 0"} {isTemplates ? "templates" : "events"}{isTemplates ? " · Choose a template and add a date" : ""}</small></div>
        {pickable.length > 0 && <button type="button" className="btn btn-white btn-sm" aria-pressed={selecting} disabled={busy} onClick={() => { setSelecting(v => !v); setSel(new Set()); }}>{selecting ? "Done selecting" : "Bulk actions"}</button>}
      </div>}
      {admin && events !== null && cards.length > 0 && <div className="events-page-toolbar">
        <label className="events-page-size"><span>Per page</span><select aria-label="Events per page" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setSel(new Set()); }} disabled={busy}>{PAGE_SIZES.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        {pageCount > 1 && <EventPages page={page} total={pageCount} change={changePage} busy={busy} position="top" />}
      </div>}
      {admin && selecting && pickable.length > 0 && (
        <div className="lib-bulk" role="group" aria-label="Bulk event actions">
          <label className="lib-pick"><input type="checkbox" disabled={busy} checked={allPicked} onChange={() => setSel(allPicked ? new Set() : new Set(pickable))} /> Select this page ({pickable.length})</label>
          {chosen.length > 0 && <>
            <span className="muted">{chosen.length} selected</span>
            <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => setActive(chosen, true, `${chosen.length} ${chosen.length === 1 ? "event" : "events"}`)}>Make active</button>
            <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={() => setActive(chosen, false, `${chosen.length} ${chosen.length === 1 ? "event" : "events"}`)}>Make inactive</button>
            <button type="button" className="btn btn-white btn-sm admin-bulk-cancel" disabled={busy} onClick={() => void cancelSelected(chosen)}>Cancel selected</button>
            <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => setSel(new Set())}>Clear</button></>}
        </div>
      )}
      {admin && tab !== "templates" && events !== null ? (!cards.length ? (
        <div className="lib-empty"><span aria-hidden="true">🗂️</span><b>{dashboardScope ? "No matching events." : focus ? "Nothing here. " : q ? `Nothing for "${q}". ` : tab === "live" ? "No live events. " : "Nothing here. "}</b>{!dashboardScope && tab === "live" && !focus && <small>Hidden events are under More statuses → Hidden.</small>}</div>
      ) : (
        <div className="ev-days">{days.map(([d, list]) => (
          <section key={d} className="ev-day"><h4>{dayLabel(d)} <small>{list.length}</small></h4>
            <ul className="ev-rows">{list.map((c) => { const e = c.ev!; const t = adminTab(c); const live = t === "live";
              const ends = istYmd(e.ends_at) !== istYmd(e.starts_at);
              return (
                <li key={c.id} className={"ev-row t-" + t + (selecting ? " selecting" : "")}>
                  {selecting && switchable(c) ? <input type="checkbox" className="ev-pick" checked={chosen.includes(e.id)} onChange={() => pick(e.id)} aria-label={`Select ${c.title}`} /> : selecting ? <span className="ev-pick" aria-hidden="true" /> : null}
                  <button type="button" className="ev-time" onClick={() => onOpen?.(e)}><b>{fmtTime(e.starts_at)}</b><small>to {fmtTime(e.ends_at)}{ends ? ` ${fmtDay(e.ends_at)}` : ""}</small><small>{fmtDur(e.starts_at, e.ends_at)}</small></button>
                  <button type="button" className="ev-main" onClick={() => onOpen?.(e)}>
                    <b>{e.emoji} {c.title}</b>{/^QA TEST ONLY\b/i.test(c.title) && <small className="admin-test-label">Test-labelled event · review visibility</small>}
                    <small>📍 {e.area ? `${e.area}, ` : ""}{cityName(e.city_slug)}</small>
                    <small className={e.host_name ? "" : "ev-warn"}>🎙️ {e.host_name ?? "No host yet"}</small>
                    {t === "drafts" ? <small className="event-row-next">Next: edit or publish</small> : live && !e.host_id ? <small className="event-row-next event-row-needed">Next: assign host</small> : live && e.pending > 0 ? <small className="event-row-next event-row-needed">Next: review {e.pending} pending</small> : t === "over" ? <small className="event-row-next">Recap &amp; photos</small> : null}
                  </button>
                  <div className="ev-side">
                    <span className={`ev-pill p-${t}`}>{PILL[t]}</span>
                    <span className="ev-seats"><b>{e.confirmed}/{e.seats}</b> booked{e.pending ? <em> · {e.pending} pending</em> : null}</span>
                    <span className="events-v2-progress" aria-hidden="true"><i style={{ width: Math.min(100, Math.max(0, e.confirmed / Math.max(1, e.seats) * 100)) + "%" }} /></span>
                    <span className="ev-price">{e.price > 0 ? `₹${e.price}` : "Free"}</span>
                    {(live || t === "hidden") && !e.pending_req && <button type="button" disabled={busy} className="admin-direct-host" onClick={() => openHost(e)}>{e.host_id ? "Change host" : "Assign host"}</button>}
                  </div>
                  <button type="button" className="events-v2-manage" onClick={() => onOpen?.(e)}>Manage event</button>
                  <details className="ev-more"><summary aria-label={`More for ${c.title}`}>⋯</summary>
                    <div className="ev-menu" role="menu">
                      <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); onOpen?.(e); }}>📋 Open details</button>
                      {live && !e.pending_req && <>
                        <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); openQuick(e, "time"); }}>🗓 Reschedule</button>
                        <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); openQuick(e, "place"); }}>📍 Change location</button>
                        <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); openHost(e); }}>🎙️ {e.host_name ? "Change host" : "Assign a host"}</button>
                      </>}
                      {(live || t === "hidden" || t === "over") && <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); openAdd(c); }}>＋ Add another date</button>}
                      {switchable(c) && <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); toggle(c); }}>{c.active ? "⏸ Hide from the site" : "🟢 Show on the site"}</button>}
                      {t === "drafts" && <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); onEdit?.(e, "draft"); }}>✏️ Edit draft</button>}
                      <button type="button" role="menuitem" onClick={(x) => { closeMenu(x); setHistFor(e); }}>🕘 History</button>
                    </div>
                  </details>
                </li>);
            })}</ul>
          </section>))}</div>
      )) : events === null && !isTemplates ? <div className="lib-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton lib-skel" />)}</div> : !cards.length ? (
        <motion.div className="lib-empty" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}><span aria-hidden="true">{tab === "inactive" ? "🌙" : "🗂️"}</span><b>Nothing here{q ? ` for "${q}"` : ""}.</b></motion.div>
      ) : (
        <motion.div className="lib-grid" key={admin ? pageKey + ":" + page : "host-grid"} layout>
          <AnimatePresence mode="popLayout">
          {shown.map((c, i) => {
            const e = c.ev; const live = !!e && e.status === "approved" && e.display_status === "active";
            const canTools = admin && live && !e!.pending_req;
            const weekly = c.sub.includes("weekly");
            const showChip = c.kind === "event" && (!c.active || c.status !== "active");
            return (
              <motion.article layout key={c.id} className={`lib-card${c.active ? "" : " off"}`}
                initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.15 } }}
                whileHover={{ y: -5 }} transition={{ ...spring, delay: Math.min(i, 10) * 0.025 }}>
                <div className="lib-img">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.image ? <img src={c.image} alt="" loading="lazy" /> : <span className="lib-emoji" aria-hidden="true">{c.emoji}</span>}
                  <span className="lib-shade" aria-hidden="true" />
                  <span className={`lib-kind k-${c.kind}`}>{c.kind === "example" ? "✦ Template" : "● Event"}</span>
                  {admin && (c.kind === "example" || live || (!!e && !c.active)) && (
                    <motion.button type="button" whileTap={{ scale: 0.9 }} className={`lib-switch${c.active ? " on" : ""}`} role="switch" aria-checked={c.active}
                      aria-label={`${c.title}: ${c.active ? "active, tap to set inactive" : "inactive, tap to set active"}`} onClick={() => toggle(c)}>
                      <span className="lib-track"><motion.i layout transition={{ type: "spring", stiffness: 700, damping: 34 }} /></span><b>{c.active ? (c.kind === "example" ? "On" : "Live") : "Off"}</b>
                    </motion.button>
                  )}
                  <span className="lib-datetag">{e ? <>🗓 {fmtDT(e.starts_at)}</> : weekly ? "↻ Repeats weekly" : "◷ One-off plan"}</span>
                </div>
                <div className="lib-body">
                  {switchable(c) && <label className="lib-pick"><input type="checkbox" checked={chosen.includes(e!.id)} onChange={() => pick(e!.id)} aria-label={`Select ${c.title}`} /> Select</label>}
                  <b className="lib-title">{c.title}</b>
                  {e && <span className="lib-when">🕒 {fmtFull(e.starts_at)} - {fmtFull(e.ends_at)} <small>· {fmtDur(e.starts_at, e.ends_at)}</small></span>}
                  {c.variants && c.variants.length > 1
                    ? <span className="lib-cities" aria-label={`Runs in ${c.variants.map((v) => cityName(v.city)).join(" and ")}`}>{c.variants.map((v) => <span key={v.city} title={v.area}>📍 {cityName(v.city)}</span>)}</span>
                    : <span className="lib-meta"><span aria-hidden="true">📍</span><span>{c.area ? `${c.area}, ` : ""}{cityName(c.city)}</span></span>}
                  {e && <span className="lib-active">{live && c.active
                    ? <>🟢 Active on <b>{fmtDay(e.starts_at)}</b>{(() => { const o = (activeDays.get(`${e.city_slug}|${e.title}`) ?? []).filter((x) => x.id !== e.id); return o.length ? <> · also {o.map((x) => fmtDay(x.at)).join(", ")}</> : null; })()}</>
                    : <>⚪ Not active · {fmtDay(e.starts_at)}</>}</span>}
                  {e && live && e.confirmed > 0 && <span className="lib-booked">🎟 {e.confirmed} booked{e.pending > 0 ? ` · ${e.pending} waiting` : ""}</span>}
                  {e && (canTools ? (
                    <button type="button" className={`lib-hostbtn${e.host_name ? "" : " empty"}${!e.host_name && e.confirmed > 0 ? " needs" : ""}`} onClick={() => setHostFor(e)} aria-label={e.host_name ? `Host: ${e.host_name}. Change host` : "Assign a host"}>
                      <span className="lib-av" aria-hidden="true">{e.host_name ? initials(e.host_name) : "+"}</span>
                      <span className="nm">{e.host_name ?? (e.confirmed > 0 ? "Needs a host - assign one" : "Assign a host")}</span><i className="go" aria-hidden="true">›</i>
                    </button>
                  ) : (
                    <span className={`lib-hostbtn static${e.host_name ? "" : " empty"}`}><span className="lib-av" aria-hidden="true">{e.host_name ? initials(e.host_name) : "?"}</span><span className="nm">{e.host_name ?? "Host announced soon"}</span></span>
                  ))}
                  {showChip && <span className="lib-status"><Chip s={c.active ? c.status! : "inactive"} /></span>}
                  {e?.pending_req && <button className="lib-pending" onClick={() => goApprovals?.(e.pending_req!)}><span className="dot" aria-hidden="true" />{e.pending_req} still waiting (old request)</button>}
                </div>
                <div className="lib-acts">
                  {c.active && <motion.button whileTap={{ scale: 0.95 }} className="lib-add" onClick={() => openAdd(c)}><span className="pl" aria-hidden="true">+</span>{admin ? "Add date" : "Use template"}</motion.button>}
                  {canTools && <div className="lib-tools">
                    <motion.button whileTap={{ scale: 0.92 }} onClick={() => openQuick(e!, "time")} aria-label={`Reschedule ${c.title}`}><span aria-hidden="true">🗓</span><span>Reschedule</span></motion.button>
                    <motion.button whileTap={{ scale: 0.92 }} onClick={() => openQuick(e!, "place")} aria-label={`Change location of ${c.title}`}><span aria-hidden="true">📍</span><span>Location</span></motion.button>
                  </div>}
                  {admin && e?.status === "draft" && <motion.button whileTap={{ scale: 0.95 }} className="lib-ghost" onClick={() => onEdit?.(e, "draft")}>✏️ Edit draft</motion.button>}
                  {admin && e && <motion.button whileTap={{ scale: 0.95 }} className="lib-ghost" onClick={() => setHistFor(e)} aria-label={`History of ${c.title}`}>🕘 History</motion.button>}
                </div>
              </motion.article>
            );
          })}
          </AnimatePresence>
        </motion.div>
      )}

      {admin && events !== null && pageCount > 1 && <div className="events-page-bottom"><span>Page {page} of {pageCount}</span><EventPages page={page} total={pageCount} change={changePage} busy={busy} position="bottom" /></div>}

      {/* reschedule / location: only the fields that change */}
      <Modal open={!!quick} onClose={() => setQuick(null)} title={quick ? `${quick.kind === "time" ? "Reschedule" : "Change location"}: ${quick.e.title}` : ""}>
        {quick && <>
          <div className="lib-now"><span>Now</span><b>{quick.kind === "time" ? `${fmtDT(quick.e.starts_at)} → ${fmtDT(quick.e.ends_at)}` : `${quick.e.area || "-"}, ${cityName(quick.e.city_slug)}`}</b></div>
          <div className="adm-form lib-when-form">
            {quick.kind === "time" ? <>
              <div className="field span2"><label htmlFor="q-date">New date *</label><input id="q-date" type="date" min={new Date().toISOString().slice(0, 10)} value={quick.date} onChange={(x) => setQuick({ ...quick, date: x.target.value })} /></div>
              <div className="field-row dt-row span2">
                <div className="field"><label htmlFor="q-st">Starts *</label><input id="q-st" type="time" value={quick.st} onChange={(x) => setQuick({ ...quick, st: x.target.value })} /></div>
                <div className="field"><label htmlFor="q-en">Ends *</label><input id="q-en" type="time" value={quick.en} onChange={(x) => setQuick({ ...quick, en: x.target.value })} /></div>
              </div>
              <p className="muted span2" style={{ fontSize: 13 }}>Booking close time keeps the same gap before the start as now (if that time has passed, bookings stay open until the start). Guests who already have a seat get a notification.</p>
            </> : <>
              <div className="field span2"><label htmlFor="q-area">Area *</label><input id="q-area" value={quick.area} maxLength={60} onChange={(x) => setQuick({ ...quick, area: x.target.value })} /></div>
              <div className="field span2"><label htmlFor="q-lm">Landmark <span className="hint">everyone sees it</span></label><input id="q-lm" value={quick.landmark} maxLength={120} placeholder="e.g. Opposite Law Garden" onChange={(x) => setQuick({ ...quick, landmark: x.target.value })} /></div>
              <div className="field span2"><label htmlFor="q-mp">Meeting point <span className="hint">everyone sees it</span></label><input id="q-mp" value={quick.meet} maxLength={200} placeholder="e.g. Host waits at the entrance with a yellow card" onChange={(x) => setQuick({ ...quick, meet: x.target.value })} /></div>
              <div className="field span2"><label htmlFor="q-ad">Full address <span className="hint">only confirmed guests</span></label><input id="q-ad" value={quick.address} maxLength={200} placeholder="Venue name, floor, street" onChange={(x) => setQuick({ ...quick, address: x.target.value })} /></div>
              <div className="field span2"><label htmlFor="q-maps">Exact location (Google Maps link)</label><input id="q-maps" type="url" inputMode="url" value={quick.maps} placeholder="https://maps.app.goo.gl/…" onChange={(x) => setQuick({ ...quick, maps: x.target.value })} />
                <small className="muted">{quick.maps.trim() && !isMapsUrl(quick.maps) ? "⚠️ " + MAPS_HINT : "Only confirmed guests see the exact pin."}</small></div>
            </>}
            <div className="field span2"><label htmlFor="q-note">Why? (optional, for the Activity log)</label><input id="q-note" value={quick.note} maxLength={200} onChange={(x) => setQuick({ ...quick, note: x.target.value })} /></div>
          </div>
          {qErr && <p className="form-msg err" role="alert">{qErr}</p>}
          <div className="adm-row-end">
            <button className="btn btn-white btn-sm" onClick={() => { const e = quick.e; setQuick(null); onEdit?.(e, "change"); }}>All fields…</button>
            <button className="btn btn-ink btn-sm" disabled={busy} onClick={sendQuick}>{busy ? "Saving…" : "Save, live now"}</button>
          </div>
        </>}
      </Modal>

      {/* host picker: people, not a dropdown */}
      <Modal open={!!hostFor} onClose={() => { if (!busy) setHostFor(null); }} title={hostFor ? `Who hosts ${hostFor.title}?` : ""}>
        {hostFor && (() => {
          const list = hosts.filter((h) => h.status === "active" && h.city_slug === hostFor.city_slug);
          return <>
            <p className="adm-note">Choose an active host in {cityName(hostFor.city_slug)}.</p>
            <input className="adm-search" aria-label="Search available hosts" placeholder="Search host name…" value={hostQuery} onChange={e => setHostQuery(e.target.value)} />
            <div className="lib-hosts">
              {list.filter(h => h.name.toLowerCase().includes(hostQuery.trim().toLowerCase())).map((h, i) => {
                const cur = String(hostFor.host_id ?? "") === String(h.id);
                return <motion.button key={h.id} type="button" className={cur ? "cur" : ""} disabled={cur || busy} onClick={() => assignHost(hostFor, String(h.id))}
                  initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} whileTap={{ scale: 0.97 }}>
                  <span className="lib-av" aria-hidden="true">{initials(h.name)}</span><span className="nm">{h.name}</span>{cur ? <em>Current ✓</em> : <i aria-hidden="true">›</i>}
                </motion.button>;
              })}
              {list.length > 0 && !list.some(h => h.name.toLowerCase().includes(hostQuery.trim().toLowerCase())) && <p className="muted">No hosts match your search.</p>}
              {!list.length && <p className="muted">No active hosts in {cityName(hostFor.city_slug)} yet. Add one in the Hosts tab.</p>}
              {hostFor.host_id != null && <button type="button" className="lib-nohost" disabled={busy} onClick={() => assignHost(hostFor, "")}>Remove host (show &quot;Host announced soon&quot;)</button>}
            </div>
          </>;
        })()}
      </Modal>

      {/* "＋ New event": pick from the library (only date/time/place to fill) or create from scratch (all fields) */}
      <Modal open={chooser} onClose={() => setChooser(false)} title="New event">
        <div className="lib-choose">
          <button type="button" onClick={() => { setChooser(false); openTab("templates"); setQ("");setSort(SORT_ALL); toast("Pick a card below and tap ＋ Add date");
            // the window unlocks scrolling only after the chooser has closed, so scroll a moment later (a scroll while locked does nothing on phones)
            setTimeout(() => document.getElementById("event-library")?.scrollIntoView({ behavior: "smooth", block: "start" }), 400); }}>
            <span aria-hidden="true">📚</span><b>Use a template</b><small>Choose a format and add a date, time and place.</small></button>
          <button type="button" onClick={() => { setChooser(false); onCreateNew?.(); }}>
            <span aria-hidden="true">✍️</span><b>Create from scratch</b><small>A brand-new event with every field.</small></button>
        </div>
      </Modal>

      <Modal open={!!add} onClose={() => {if(!busy)setAdd(null);}} title={add ? `Add a date: ${add.card.title}` : ""}>
        {add && <>
          <p className="adm-note">Review the details and choose the date, time, venue and capacity. {admin ? "It goes live as soon as you add it." : "The team approves it before it goes live."}</p>
          <div className="adm-form lib-when">
            {admin && !lockCity && <div className="field span2"><span className="lib-lbl" id="lib-city-l">Which city? *</span>
              <div className="lib-citypick" role="radiogroup" aria-labelledby="lib-city-l">{CITIES.filter((c) => CONFIG.cities[c]?.live && (!isCityScopedTemplate(add.card.form?.event_type ?? "") || templateIsAvailable(add.card.form?.event_type ?? "", c)) && (!add.card.limitedCities || add.card.variants?.some(v => v.city === c))).map((c) => {
                const on = add.f.city_slug === c; const v = add.card.variants?.find((x) => x.city === c);
                return <button key={c} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => pickCity(c)}>
                  {on && <motion.span layoutId="lib-city-bg" className="bg" transition={spring} />}
                  <span className="tx"><b>{cityName(c)}</b>{v?.area ? <small>{v.area}</small> : null}</span></button>;
              })}</div></div>}
            <div className="field"><label htmlFor="lib-cat">Category</label><select id="lib-cat" value={add.f.category} onChange={(e) => setF({ category: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.label}</option>)}<option value="other">✦ Other</option></select></div>
            {add.f.category === "other" && <div className="field"><label htmlFor="lib-category-other">Your category *</label><input id="lib-category-other" value={add.f.other} maxLength={40} onChange={(e) => setF({ other: e.target.value })} /></div>}
            <EventTypePicker city={add.f.city_slug} searchable={true} title={add.f.title} category={add.f.category} type={add.f.event_type} image={add.f.image_url} onChange={setF} />
            <AudiencePick value={add.f.audience} onChange={(v) => setF({ audience: v })} />
            <DayPartPick value={add.f.day_part} starts={add.f.starts} onChange={(v) => setF({ day_part: v })} />
            <div className="field"><label htmlFor="lib-date">{add.rep.days.length ? "First date *" : "Date *"}</label><input id="lib-date" type="date" min={new Date().toISOString().slice(0, 10)} value={add.date} onChange={(e) => setWhen(e.target.value, startT, endT)} /></div>
            <RepeatPick value={add.rep} firstYmd={add.date} onChange={(r) => setAdd({ ...add, rep: r })} />
            <div className="field-row dt-row span2">
              <div className="field"><label htmlFor="lib-st">Starts *</label><input id="lib-st" type="time" value={startT} onChange={(e) => setWhen(add.date, e.target.value, endT)} /></div>
              <div className="field"><label htmlFor="lib-en">Ends *</label><input id="lib-en" type="time" value={endT} onChange={(e) => setWhen(add.date, startT, e.target.value)} /></div>
            </div>
            <div className="field"><label htmlFor="lib-area">Area *</label><input id="lib-area" value={add.f.area} maxLength={60} readOnly={add.card.limitedCities} onChange={(e) => setF({ area: e.target.value })} /></div>
            <div className="field"><label htmlFor="lib-maps">Exact location (Google Maps link)</label><input id="lib-maps" type="url" inputMode="url" value={add.f.maps_url} placeholder="https://maps.app.goo.gl/…" onChange={(e) => setF({ maps_url: e.target.value })} />
              {add.f.maps_url.trim() && !isMapsUrl(add.f.maps_url) && <small className="muted">⚠️ {MAPS_HINT}</small>}</div>
            <div className="field"><label htmlFor="lib-address">Exact venue address</label><input id="lib-address" value={add.f.address} onChange={e=>setF({address:e.target.value})} placeholder="Venue name and street" /></div>
            <div className="field"><label htmlFor="lib-meeting">Meeting point</label><input id="lib-meeting" value={add.f.meeting_point} onChange={e=>setF({meeting_point:e.target.value})} /></div>
            <div className="field"><label htmlFor="lib-seats">Seats *</label><input id="lib-seats" type="number" min={2} max={500} value={add.f.seats} onChange={e=>setF({seats:e.target.value})} /></div>
            <div className="field"><label htmlFor="lib-close">Booking closes (IST)</label><input id="lib-close" type="datetime-local" value={add.f.closes || (add.date && startT && endT ? toLocalInput(defaultBookingClose({...add.f, ends: endT < startT ? nextDay(`${add.date}T${endT}`) : `${add.date}T${endT}`})) : "")} onChange={e=>setF({closes:e.target.value})}/><button type="button" className="adm-link" onClick={()=>setF({closes:""})}>Use default deadline</button></div>
            <div className="field span2"><label htmlFor="lib-description">Description, requirements, expenses and optional age *</label><textarea id="lib-description" rows={4} maxLength={600} value={add.f.blurb} onChange={e=>setF({blurb:e.target.value})}/></div>
            <div className="field span2"><label htmlFor="lib-steps">Itinerary *</label><textarea id="lib-steps" rows={3} value={add.f.steps} onChange={e=>setF({steps:e.target.value})}/></div>
            <div className="field"><label htmlFor="lib-price-type">Price type</label><select id="lib-price-type" value={add.f.price_type} onChange={(e) => setF({ price_type: e.target.value, closes: "", ...(e.target.value === "free" ? { price: "0" } : {}) })}>
              {[["free", "Free booking"], ["reservation", "Seat reservation"], ["per person", "Per person"], ["estimate", "Estimate"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            {add.f.price_type !== "free" && <div className="field"><label htmlFor="lib-price">Price ₹</label><input id="lib-price" type="number" inputMode="numeric" min={0} max={100000} value={add.f.price} onChange={(e) => setF({ price: e.target.value, closes: "" })} /></div>}
            {admin && <div className="field span2"><label htmlFor="lib-host">Host</label><select id="lib-host" value={add.f.host_id} onChange={(e) => setF({ host_id: e.target.value })}>
              <option value="">Not decided yet (shows &quot;Host announced soon&quot;)</option>{addHosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>}
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{add.f.price_type === "free" ? "₹0 booking fee (activity expenses may be separate)" : `₹${add.f.price} ${add.f.price_type}`} · {add.f.seats} seats · free bookings close at end; paid default 2 hours before start</p>
          {err && <p className="form-msg err" role="alert">{err}</p>}
          <div className="adm-row-end">
            <button className="btn btn-white btn-sm" disabled={busy} onClick={() => setAdd(null)}>Close</button>
            {!admin && onCustomize && <button className="btn btn-white btn-sm" disabled={busy} onClick={()=>{onCustomize({...add.f,ends:add.date && startT && endT && endT<startT?nextDay(`${add.date}T${endT}`):add.f.ends},add.rep);setAdd(null);}}>Customize & preview</button>}
            <button className="btn btn-ink btn-sm" disabled={busy} onClick={create}>{busy ? "Sending…" : `${repeatDates(add.date, add.rep).length > 1 ? `Add ${repeatDates(add.date, add.rep).length} dates` : "Add"}${admin ? ", live now" : " & send to the team"}`}</button>
          </div>
        </>}
      </Modal>
      <Modal open={!!histFor} onClose={() => setHistFor(null)} wide title={histFor ? `History: ${histFor.title}` : ""}>{histFor && <EventHistory id={histFor.id} />}</Modal>
      <Modal open={!!cancelResult} onClose={() => setCancelResult(null)} title="Cancellation results">
        {cancelResult && <div className="adm-note" role="status"><b>{cancelResult.submitted} cancellation requests submitted.</b><p>Check Events / Approvals for the final status.</p>{cancelResult.failures.length > 0 && <><p>{cancelResult.failures.length} could not be confirmed:</p><ul>{cancelResult.failures.map((f, i) => <li key={i}><b>{f.title}</b>: {f.message}</li>)}</ul></>}</div>}
      </Modal>
      <Modal open={!!bulk} onClose={() => setBulk(null)} title={bulk ? (bulk.blocked.length && !bulk.active ? "These events have bookings" : bulk.active ? "Some events were not switched on" : "Some events were not switched off") : ""}>
        {bulk && <>
          {!bulk.active && bulk.blocked.length > 0 && <p className="adm-note">An event with bookings can&apos;t be set inactive. Cancel it with a reason instead, so the guests are told and refunded.{bulk.changed ? ` The other ${bulk.changed} ${bulk.changed === 1 ? "event was" : "events were"} set inactive.` : ""}</p>}
          {bulk.blocked.length > 0 && <div className="tbl-wrap"><table className="adm-tbl">
            <thead><tr><th>Event</th><th>Booked seats</th><th>Date and time</th></tr></thead>
            <tbody>{bulk.blocked.map((b) => <tr key={b.id}><td>{b.title}</td><td><b>{b.booked}</b>{b.waiting ? ` + ${b.waiting} waiting` : ""}</td><td style={{ whiteSpace: "nowrap" }}>{fmtFull(b.starts_at)} - {fmtFull(b.ends_at)}</td></tr>)}</tbody>
          </table></div>}
          {bulk.failed.length > 0 && <ul className="muted" style={{ fontSize: 13 }}>{bulk.failed.map((f) => <li key={f.id}><b>{f.title}</b>: {f.error}</li>)}</ul>}
          <div className="adm-row-end"><button className="btn btn-ink btn-sm" onClick={() => setBulk(null)}>OK</button></div>
        </>}
      </Modal>
      {ui}
    </section>
  );
}


