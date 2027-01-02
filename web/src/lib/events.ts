// Builds every dated meetup from the templates in data.ts, plus small helpers.
// Dates are relative to "today", so this runs in the browser (never at build time).
import { CONFIG } from "./config";
import { whatsappDraftLink } from "./whatsapp-draft";
import { GIFT_SPORTS, sportCoverOptions } from "./gift-sports";
import { localTemplateCover } from "./template-cities";
import { cityLabel } from "./cities";
import { CATEGORIES, PALETTES, TEMPLATES } from "./data";
import manifest from "./image-manifest.json";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
type Manifest = { events: Record<string, string[]>; templateCovers: Record<string, string[]> };
const M = manifest as unknown as Manifest;
/** Reusable event types only; dated instance photo folders remain available to typeImages. */
export const EVENT_TYPES: string[] = Object.keys(M.events).filter(type => !/-\d{8}$/.test(type));
/** Discover uses the reusable type catalogue, never dated event instances. */
export const DISCOVER_TYPES: string[] = [...new Set([...EVENT_TYPES, ...GIFT_SPORTS.map(s => s.eventType)])];
/** Site path of an image in an event-type folder (stored in the database as this path). */
export const typeImagePath = (type: string, file: string) => `/images/events/${encodeURIComponent(type)}/${encodeURIComponent(file)}`;
/** Images in public/images/events/<type>/ (cover.* first), as usable URLs. */
export const typeImages = (type: string | null | undefined): string[] => (type && M.events[type] ? M.events[type].map((f) => BASE + typeImagePath(type, f)) : []);
/** Real photos only; generated cover art is excluded from sections labeled as meetup photos. */
export const typePhotos = (type: string | null | undefined): string[] => typeImages(type).filter((src) => !src.endsWith("/cover.webp"));
/** A stored image: "/images/…" paths get the site prefix, uploaded https:// links stay as they are. */
export const imgSrc = (u: string | null | undefined): string | null => (!u ? null : u.startsWith("/") ? BASE + u : u);
/** The example plans' photo folders. */
export const TEMPLATE_TYPE: Record<string, string> = {
  "introverts-dinner": "Introverts' Dinner", "board-games-chai": "Boards & Chai", "mafia-night": "Mafia Night", "pickleball-dinner": "Pickleball & Dinner",
  "run-club": "Run & Coffee", "home-cinema": "Home Cinema", "book-club-lunch": "Books & Bites", "open-mic": "Open Mic", "craft-workshop": "Craft & Chill",
  "sketch-walk": "Sketch Walk", "food-walk": "Street Food Walk", "sunrise": "Sunrise Trek", "quiz-night": "Quiz Night", "deep-talks": "2AM Deep Talks",
  "karaoke": "Karaoke Chaos", "bonfire": "Bonfire Jam", "life-lunch": "Life & Lunch", "badminton": "Smash & Chai", "women-brunch": "Sunday Breakfast Club",
  "salsa": "Salsa Social", "photo-walk": "Photo Walk", "night-sky-trip": "Stargazing Trip",
};
/** Discover: an event type with no date yet ("idea"). Swipes on it are stored as plan_ref "idea-<type-slug>-<city>". */
export const typeSlug = (t: string) => t.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
// A title can share a slug with another type. Keep the original first-match order.
const eventTypeBySlug = new Map<string, string>();
for (const name of EVENT_TYPES) {
  const slug = typeSlug(name);
  if (!eventTypeBySlug.has(slug)) eventTypeBySlug.set(slug, name);
}
export const ideaRef = (type: string, city: string) => `idea-${typeSlug(type)}-${city}`;
/** "idea-uno-chaos-ahmedabad" → { type: "UNO Chaos", city: "ahmedabad" } (null for normal plans) */
export const ideaFromRef = (ref: string): { type: string; city: string } | null => {
  if (!ref.startsWith("idea-")) return null;
  for (const t of DISCOVER_TYPES) { const pre = `idea-${typeSlug(t)}-`; const city = ref.slice(pre.length); if (ref.startsWith(pre) && CONFIG.cities[city]) return { type: t, city }; }
  return null;
};
/** Cover art and photos for an example plan (by its key), from its event-type folder. */
export const eventImages = (key: string): string[] => {
  const cover = typeCover(TEMPLATE_TYPE[key]);
  return cover ? [cover, ...typePhotos(TEMPLATE_TYPE[key])] : typePhotos(TEMPLATE_TYPE[key]);
};

export type MeetEvent = {
  id: string; key: string; city: string; date: Date; day: number; title: string;
  cat: string; time: string; end: string; area: string; hosts: string[];
  paymentMode?: "online" | "whatsapp";
  price: number; priceType: "free" | "reservation" | "per person" | "estimate";
  seats: number; left: number; emoji: string; pal: number; pattern: string;
  blurb: string; steps: string[]; tags: string[]; image: string | null;
  publicHostName?: string; // Public attribution only; never grants host readiness or access.
  startInstant?: string; endInstant?: string; hostId?: number; bookingClosesAt?: Date;   // real events from the admin desk only
  verified?: boolean; completedVerified?: boolean;
  eventType?: string | null;                 // folder name in public/images/events
  audience: Audience;                        // who can come
  part?: "day" | "night";                    // chosen by the team; empty = from the start time
};
export type Audience = "mixed" | "men" | "women";
export const AUDIENCE_LABEL: Record<Audience, string> = { mixed: "Mixed", men: "Boys only", women: "Girls only" };
/** Day plan (starts before 5 pm) or night plan. */
export const dayPart = (e: Pick<MeetEvent, "time"> & { part?: "day" | "night" }): "day" | "night" => e.part ?? (mins(e.time) < 17 * 60 ? "day" : "night");

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Indian meetup calendar dates are represented as local date-only values.
const indiaDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const indiaDay = (instant: Date) => {
  const [y,m,d] = indiaDayFormat.formatToParts(instant)
    .reduce((out, part) => { const i = ["year","month","day"].indexOf(part.type); if (i >= 0) out[i] = Number(part.value); return out; }, [] as number[]);
  return new Date(y,m-1,d);
};
export const startOfToday = () => indiaDay(new Date());
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** Count the same published dates shown in Explore, across calendar weeks. */
export function cityEventCounts(events: MeetEvent[], now = Date.now()): Record<string, { live: number; upcoming: number }> {
  const counts: Record<string, { live: number; upcoming: number }> = {};
  for (const event of events) {
    if (!isDiscoveryEvent(event) || !isExploreEvent(event, now)) continue;
    const city = counts[event.city] ??= { live: 0, upcoming: 0 };
    if (startsAt(event).getTime() <= now) city.live += 1;
    else city.upcoming += 1;
  }
  return counts;
}

const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
export const mins = (t: string) => { const m = /(\d+)(?::(\d+))?\s*(am|pm)/i.exec(t || ""); if (!m) return 0; let h = +m[1] % 12; if (/pm/i.test(m[3])) h += 12; return h * 60 + (+m[2] || 0); };
export const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return Math.abs(h); };

const PAST_DAYS = 35, AHEAD_DAYS = 28;

/** A plan added from the admin page (table custom_plans). */
export type CustomPlan = {
  id: number; city_slug: string; title: string; category: string; starts_on: string; time_label: string; end_label: string | null;
  payment_mode?: "online" | "whatsapp";
  area: string; price: number; price_type: MeetEvent["priceType"]; seats: number; emoji: string; blurb: string;
  steps: string[]; tags: string[]; host_name: string | null; status: string;
  verified?: boolean; completedVerified?: boolean;
  plan_ref: string; host_id: number | null; category_other?: string | null; event_type?: string | null; image_url?: string | null; starts_at: string; ends_at: string; booking_closes_at: string; deleted_at: string | null; cancel_reason: string | null; is_active?: boolean; audience?: Audience; day_part?: "day" | "night" | null;
};
const PATTERNS = ["dots", "grid", "rings", "stripes", "sun", "waves"];
export const customPlanId = (c: Pick<CustomPlan, "id" | "city_slug" | "starts_on"> & { plan_ref?: string }) => c.plan_ref || `x${c.id}-${c.city_slug}-${c.starts_on.replace(/-/g, "")}`;

export function buildEvents(today: Date, custom: CustomPlan[] = [], hidden: Set<string> = new Set(), activeCitySlugs = Object.keys(CONFIG.cities)) {
  const diff = (d: Date) => Math.round((d.getTime() - today.getTime()) / 864e5);
  const all: MeetEvent[] = [];
  activeCitySlugs.forEach((city) => {
    (CONFIG.samplePlans ? TEMPLATES : []).filter((t: any) => !hidden.has(t.key)).forEach((t: any) => {
      const ov = t.cities && t.cities[city]; if (!ov) return;
      const dates: Date[] = [];
      if (t.once != null) dates.push(addDays(today, t.once));
      else for (let i = -PAST_DAYS; i < AHEAD_DAYS; i++) {
        const d = addDays(today, i);
        if (!t.days.includes(d.getDay())) continue;
        const week = Math.floor(d.getTime() / (7 * 864e5));
        if (t.every && week % t.every !== 0) continue;
        dates.push(d);
      }
      dates.forEach((d) => {
        const week = Math.floor(d.getTime() / (7 * 864e5));
        let title = ov.title || t.title;
        if (t.themes) title += " · " + t.themes[week % t.themes.length];
        const id = `${t.key}-${city}-${ymd(d)}`;
        const seats = ov.seats || t.seats;
        const taken = Math.min(seats, Math.floor(seats * (0.35 + (hash(id) % 60) / 100)));
        all.push({
          id, key: t.key, city, date: d, day: diff(d), title,
          cat: t.cat, time: ov.time || t.time, end: ov.end || t.end, area: ov.area,
          hosts: ["tba"], price: ov.price ?? t.price, priceType: t.priceType,
          seats, left: Math.max(0, seats - taken), emoji: ov.emoji || t.emoji,
          pal: ov.pal ?? t.pal, pattern: t.pattern, blurb: ov.blurb || t.blurb,
          steps: t.steps, tags: t.tags || [], image: imgSrc(eventCoverPath(TEMPLATE_TYPE[t.key], city, null, t.cat)), eventType: TEMPLATE_TYPE[t.key] ?? null,
          audience: (t.tags || []).includes("Girls only") ? "women" : "mixed",
        });
      });
    });
  });
  custom.forEach((c) => {
    if (c.status !== "approved" || c.deleted_at || c.is_active === false || !activeCitySlugs.includes(c.city_slug)) return;
    const [y, m, dd] = c.starts_on.split("-").map(Number);
    const d = new Date(y, m - 1, dd);
    const id = customPlanId(c);
    all.push({
      id, key: `x${c.id}`, city: c.city_slug, date: d, day: diff(d), title: c.title, cat: c.category,
      time: c.time_label, end: c.end_label || "", area: c.area, hosts: [c.host_id && c.host_name ? c.host_name : "tba"],
      publicHostName: c.host_id ? undefined : /^Hosted by ([^.!?\n]{1,80})\.\s/i.exec(c.blurb ?? "")?.[1].trim(),
      price: id === "x1139-bhilwara-20261226" ? 0 : c.price, priceType: id === "x1139-bhilwara-20261226" ? "free" : c.price_type, paymentMode: c.payment_mode, seats: c.seats, left: c.seats, emoji: c.emoji || "✨",
      pal: hash(id) % 8, pattern: PATTERNS[hash(id) % PATTERNS.length], blurb: c.blurb,
      steps: c.steps ?? [], verified: c.verified === true, completedVerified: c.completedVerified === true,
      tags: ["New", ...(c.category === "other" && c.category_other ? [c.category_other] : []), ...(c.tags || [])], image: imgSrc(eventCoverPath(c.event_type, c.city_slug, c.image_url, c.category, c.title)), eventType: c.event_type ?? null,
      startInstant: c.starts_at, endInstant: c.ends_at, hostId: c.host_id ?? undefined, bookingClosesAt: c.booking_closes_at ? new Date(c.booking_closes_at) : undefined,
      audience: c.audience ?? "mixed", part: c.day_part ?? undefined,
    });
  });
  // A real event added from an example plan (same plan, city and day) replaces that day's example copy: one card, never two.
  const norm = (e: MeetEvent) => `${e.city}|${ymd(e.date)}|${e.title.split(" · ")[0].trim().toLowerCase()}`;
  const realDays = CONFIG.samplePlans ? new Set(all.filter((e) => e.key.startsWith("x")).map(norm)) : null;
  const seen = new Set<string>();
  const list = all.filter((e) => (!realDays || e.key.startsWith("x") || !realDays.has(norm(e))) && !seen.has(e.id) && (seen.add(e.id), true));
  list.sort((a, b) => a.date.getTime() - b.date.getTime() || mins(a.time) - mins(b.time));
  return { all: list, upcoming: list.filter((e) => e.day >= 0 || endsAt(e).getTime() > Date.now()), past: list.filter((e) => e.day < 0 && endsAt(e).getTime() <= Date.now()).reverse() };
}

/* ---------- formatting ---------- */
export const fmtDay = (d: Date) => `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
export const relDay = (d: Date, today: Date) => {
  const n = Math.round((d.getTime() - today.getTime()) / 864e5);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : fmtDay(d);
};
export const hostNames = (e: MeetEvent) => e.hosts.filter(h => h && h !== "tba").join(" & ") || "Host will be assigned soon";
/** True when a real event has no host picked yet. */
/** Explicit QA-only titles are excluded from customer discovery, not booking history or admin. */
export const isPublicEventTitle = (title: string) => !/(^\s*(QA(\s|$)|TEST(\s|$)|DEMO(\s|$)|DUMMY(\s|$)|STAGING\s+(?:AUDIT|FOUR\s+ROLE\s+TEST|PRACTICE)(?:\s|$))|\sQA\s*[—–-]|QA\s+TEST\s+ONLY)/i.test(title);
export const isDiscoveryEvent = (e: Pick<MeetEvent, "title" | "key">) => e.key.startsWith("x") && isPublicEventTitle(e.title);
export const hostTba = (e: MeetEvent) => !e.hosts.some(h => h && h !== "tba");
/** "Hosted by <host from the database>" - or "Host announced soon" when the team hasn't picked one yet. */
export const hostLine = (e: MeetEvent) => (hostTba(e) ? (e.publicHostName ? `Hosted by ${e.publicHostName}` : "Host to be announced") : `Hosted by ${hostNames(e)}`);
const RUN_COVERS = ["/images/template-covers/run-and-coffee/2.webp", "/images/template-covers/run-and-coffee/1.webp"];
export const isRunningCoverType = (title: string) => /\b(?:run(?:ning)? club|run\s*(?:&|and|\+)\s*coffee)\b/i.test(title);
const COVER_GROUPS: Record<string, string[]> = {
  food: ["Supper Club", "Street Food Walk", "Sunday Breakfast Club", "Cooking Club", "Potluck Picnic", "Mystery Dinner"],
  sports: ["Pickleball & Dinner", "Smash & Chai", "Hoop & Chill", "Turf Showdown", "Rock Climbing", "Bowling Bash"],
  games: ["Boards & Chai", "Quiz Night", "Mafia Night", "Jenga Questions", "Wavelength", "Human Bingo"],
  night: ["Coffee Rave", "Karaoke Chaos", "Open Mic", "Salsa Social", "Listening Party", "Bonfire Jam"],
  outing: ["City Scavenger Hunt", "Heritage Walk", "Photo Walk", "Cycling Club", "Go-Karting Night", "Potluck Picnic"],
  art: ["Tote Painting", "Pottery & Chai", "Sketch Walk", "Cake Painting", "Craft & Chill", "Sip & Paint"],
  film: ["Home Cinema", "Movie Pitch", "Bollywood Charades", "Quiz Night", "PowerPoint Night", "Two Truths, Lie"],
  trips: ["Sunrise Trek", "Stargazing Trip", "Bonfire Jam", "Cycling Club", "Heritage Walk", "Photo Walk"],
  chai: ["Chai & Poetry", "Pottery & Chai", "Boards & Chai", "Books & Bites", "Origami & Coffee", "Sunday Breakfast Club"],
  tech: ["Techies Unwind", "PowerPoint Night", "Hot Takes Night", "Coffee Rave", "2AM Deep Talks", "Life & Lunch"],
  bhakti: ["Acoustic Jam", "Chai & Poetry", "Listening Party", "Bonfire Jam", "Silent Reading", "Sunrise Trek"],
  fitness: ["Cycling Club", "Sunrise Trek", "Rock Climbing", "Smash & Chai", "Hoop & Chill", "Turf Showdown"],
  music: ["Acoustic Jam", "Listening Party", "Open Mic", "Karaoke Chaos", "Bonfire Jam", "Coffee Rave"],
  dance: ["Salsa Social", "Coffee Rave", "Karaoke Chaos", "Acoustic Jam", "Open Mic", "Listening Party"],
  comedy: ["Improv Comedy", "Open Mic", "Two Truths, Lie", "Hot Takes Night", "PowerPoint Night", "Bollywood Charades"],
  books: ["Books & Bites", "Book Swap", "Silent Reading", "Chai & Poetry", "Whose Story", "2AM Deep Talks"],
  workshop: ["Craft & Chill", "Candle Making", "Origami & Coffee", "Pottery & Chai", "Tote Painting", "Cooking Club"],
  networking: ["Techies Unwind", "Life & Lunch", "Find Your Pair", "Introverts' Dinner", "Human Bingo", "Supper Club"],
  volunteer: ["Volunteer Drive", "Potluck Picnic", "Heritage Walk", "City Scavenger Hunt", "Life & Lunch", "Cooking Club"],
  other: ["Life & Lunch", "Craft & Chill", "Potluck Picnic", "Photo Walk", "Supper Club", "2AM Deep Talks"],
};

// Cache only known, immutable manifest entries. Titles from visitors never become cache keys.
const illustrationPaths = new Map<string, string[]>();
function templateIllustrations(type: string): string[] {
  const slug = typeSlug(type);
  const cached = illustrationPaths.get(slug);
  if (cached) return cached;
  const files = M.templateCovers[slug];
  if (!Array.isArray(files)) return [];
  const paths = files
    .filter(file => /^[12]\.webp$/.test(file))
    .map(file => `/images/template-covers/${slug}/${encodeURIComponent(file)}`);
  illustrationPaths.set(slug, paths);
  return paths;
}

/** Preserve previously stored template covers that remain in the asset manifest. */
export function normalizeRetiredTemplateCover(value: string): string {
  const match = /^\/images\/template-covers\/([a-z0-9-]+)\/([345]\.webp)$/.exec(value);
  if (!match) return value;
  const files = M.templateCovers[match[1]];
  if (!files?.includes("2.webp") || files.includes(match[2])) return value;
  return `/images/template-covers/${match[1]}/2.webp`;
}

function typeCoverPath(type: string | null | undefined): string | null {
  if (!type) return null;
  if (isRunningCoverType(type)) return RUN_COVERS[0];
  const illustrations = templateIllustrations(type);
  return illustrations[1] ?? illustrations[0] ?? sportCoverOptions(type)[0]?.src ?? null;
}

export const typeCover = (type: string | null | undefined) => imgSrc(typeCoverPath(type));

/** Only first-party, explicitly uploaded cover URLs can override template illustrations. */
export function isUploadedEventCover(value: string | null | undefined): boolean {
  if (!value || !/^https:\/\//i.test(value) || !CONFIG.supabaseUrl) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === new URL(CONFIG.supabaseUrl).origin &&
      /^\/storage\/v1\/object\/public\/event-media\/covers\/[a-zA-Z0-9-]+\.(webp|jpg|png)$/.test(url.pathname) && !url.search && !url.hash;
  } catch { return false; }
}

/** A custom cover is separate from the legacy event-type photo gallery. */
export function eventCoverPath(type: string | null | undefined, city: string, current?: string | null, category = "other", title = ""): string | null {
  if (city === "bhilwara" && current === "/images/events/bollytech-bhilwara-20261226/cover.webp") return current;
  if (isUploadedEventCover(current)) return current!;
  const resolvedType = type && typeCoverPath(type)
    ? type
    : eventTypeBySlug.get(typeSlug(title.split(" · ", 1)[0])) || type || "";
  const slug = typeSlug(resolvedType);
  if (current && [3, 4, 5].some(n => current === `/images/template-covers/${slug}/${n}.webp` && M.templateCovers[slug]?.includes(`${n}.webp`))) return current;
  // Avoid constructing every picker label while rendering event lists.
  const sport = sportCoverOptions(resolvedType);
  if (sport.length) return sport.find(option => option.src === current)?.src ?? sport[0].src;
  if (isRunningCoverType(resolvedType)) return RUN_COVERS.find(src => src === current) ?? RUN_COVERS[0] ?? null;
  const art = templateIllustrations(resolvedType);
  if (art.length) return current && art.includes(current) ? current : art[1] ?? art[0];
  const covers = eventCoverChoices(resolvedType, category, city);
  return covers.find(option => option.src === current)?.src ?? covers[0]?.src ?? null;
}

export function eventCoverChoices(type: string, category: string, city?: string): { src: string; label: string }[] {
  const sports = sportCoverOptions(type);
  if (sports.length) return sports;
  if (isRunningCoverType(type)) return RUN_COVERS.map(src => ({ src, label: `Run Club · Illustration ${src.split("/").at(-1)?.[0]}` }));
  const illustrations = templateIllustrations(type).map(src => ({ src, label: `${type} · Illustration ${src.split("/").at(-1)?.[0]}` }));
  if (illustrations.length > 1) [illustrations[0], illustrations[1]] = [illustrations[1], illustrations[0]];
  if (illustrations.length) return illustrations;
  const local = city && localTemplateCover(type, city);
  if (local) return [{ src: local, label: `${type} · Local illustration` }];
  const titles = COVER_GROUPS[category] ?? COVER_GROUPS.other;
  return titles.flatMap(label => {
    const src = typeCoverPath(label);
    return src ? [{ src, label }] : [];
  }).slice(0, 6);
}

/** Keep the existing Run Club default stable while honoring either chosen illustration. */
export function runningCover(e: MeetEvent): string | null {
  if (!isRunningCoverType(e.eventType || e.title)) return null;
  if (isUploadedEventCover(e.image)) return e.image;
  if (e.image && RUN_COVERS.some((src) => imgSrc(src) === e.image)) return e.image;
  return imgSrc(RUN_COVERS[0]);
}
/** Same zero-fee rule as booking checkout and the price filter. Extras are not included. */
export const hasFreeBooking = (e: Pick<MeetEvent, "priceType" | "price">) => e.priceType === "free" || e.price === 0;
export const bookingPriceText = (e: MeetEvent) => hasFreeBooking(e) ? "Free booking" : priceShort(e);
export const bookingPriceLabel = (e: MeetEvent) => hasFreeBooking(e) ? "Venue expenses may apply" : e.price > 0 && e.priceType !== "free" ? "per person · Pay after approval" : priceLabel(e);
export const priceShort = (e: MeetEvent) =>
  e.priceType === "free" ? "₹0" : e.priceType === "estimate" ? `~₹${e.price.toLocaleString("en-IN")}` : `₹${e.price.toLocaleString("en-IN")}`;
export const priceLabel = (e: MeetEvent) =>
  ({ free: "booking fee · extras may apply", reservation: "booking fee", "per person": "per person", estimate: "estimated total" })[e.priceType];
export const catOf = (id: string) => CATEGORIES.find((c: any) => c.id === id) || (id === "other" ? { id: "other", label: "Something new", icon: "✦" } : CATEGORIES[0]);
export const eventSeriesKey = (e: MeetEvent) =>
  JSON.stringify([e.title, e.city, e.area, e.audience, e.price, e.priceType]);
export const eventUrl = (e: MeetEvent | string) => `/event/?id=${encodeURIComponent(typeof e === "string" ? e : e.id)}`;
export const palette = (i: number): [string, string] => PALETTES[i % PALETTES.length];
export const cityName = (c: string) => (c === "all" ? "All cities" : cityLabel(c) || "your city");

export function whatsappLink(text: string) {
  return /^91[6-9]\d{9}$/.test(CONFIG.whatsapp) ? whatsappDraftLink(text, CONFIG.whatsapp) : `mailto:${CONFIG.email}?subject=Minglos%20support&body=${encodeURIComponent(text)}`;
}

/** Price filter shared by Home and Explore: Free · ₹99 · more than ₹99 */
export type PriceBand = "all" | "free" | "99" | "more";
export const PRICE_BANDS: [PriceBand, string][] = [["all", "Any price"], ["free", "No booking fee"], ["99", "₹99"], ["more", "Above ₹99"]];
export const priceOk = (e: MeetEvent, b: string) =>
  b === "all" || (b === "free" ? hasFreeBooking(e) : b === "99" ? e.priceType !== "free" && e.price > 0 && e.price <= 99 : e.priceType !== "free" && e.price > 99);

/* ---------- plan times (used by Your plans, the door pass and calendar files) ---------- */
const indianTime = (day: Date, minutes: number) => new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes - 330));
export const startsAt = (e: MeetEvent) => e.startInstant ? new Date(e.startInstant) : indianTime(e.date, mins(e.time));
export const endsAt = (e: MeetEvent) => {
  if (e.endInstant) return new Date(e.endInstant);
  const start = startsAt(e);
  if (!e.end) return new Date(+start + 7200000);
  const end = indianTime(e.date, mins(e.end));
  return end <= start ? new Date(+end + 86400000) : end;
};
/** The event's real-time phase. Booking and event phases are independent. */
export const eventPhase = (e: MeetEvent, now = Date.now()): "upcoming" | "live" | "ended" =>
  now < startsAt(e).getTime() ? "upcoming" : now < endsAt(e).getTime() ? "live" : "ended";
/** Explore is for upcoming and ongoing meetups, not past events. */
export const isExploreEvent = (e: MeetEvent, now: number) => Number(endsAt(e)) > now;
/** Use the stored booking cutoff, preserving previously published events. */
export const bookingClosesAt = (e: MeetEvent) => e.bookingClosesAt ?? (hasFreeBooking(e) ? endsAt(e) : new Date(startsAt(e).getTime() - 2 * 3600e3));
/** "open" → can request · "closed" → registration closed, event not ended · "ended" → the event has finished. */
export const bookingState = (e: MeetEvent, now = Date.now()): "open" | "closed" | "ended" =>
  now >= endsAt(e).getTime() ? "ended" : !isDiscoveryEvent(e) || now >= bookingClosesAt(e).getTime() ? "closed" : "open";
/** The exact spot is shared 2 hours before the start (8 pm the night before for morning plans). */
export const addressDropAt = (e: MeetEvent) => {
  const s = startsAt(e);
  if (+s - +indianTime(indiaDay(s), 0) < 10 * 36e5) return indianTime(indiaDay(s), -240);
  return new Date(s.getTime() - 2 * 36e5);
};
export const fmtTime = (d: Date) => d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s+/g, " ").toLowerCase();
export const fmtWhen = (d: Date) => `${fmtDay(indiaDay(d))}, ${fmtTime(d)}`;

/** Downloads an .ics file so the plan lands in the phone's calendar. */
export function downloadCalendar(e: MeetEvent) {
  const z = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/[\,;]/g, (m) => "\\" + m).replace(/\n/g, "\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${CONFIG.brand}//plans//EN`, "BEGIN:VEVENT",
    `UID:${e.id}@${CONFIG.brand}`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(startsAt(e))}`, `DTEND:${z(endsAt(e))}`,
    `SUMMARY:${esc(`${e.title} · ${CONFIG.brand}`)}`, `LOCATION:${esc(`${e.area}, ${CONFIG.cities[e.city].name}`)}`,
    `DESCRIPTION:${esc(`Hosted by ${hostNames(e)}. The exact spot is shared on WhatsApp before the plan. Show your door pass at the door.`)}`,
    "BEGIN:VALARM", "TRIGGER:-PT3H", "ACTION:DISPLAY", "DESCRIPTION:Plan today", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `${e.key}.ics`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Home "real moments" strip: event photos (captioned) interleaved with the miscellaneous folder. */
export function momentPhotos(limit = 24): { src: string; caption?: string }[] {
  const ev = EVENT_TYPES.flatMap((t) => typePhotos(t).slice(0, 2).map((src) => ({ src, caption: t })));
  const misc = EVENT_TYPES.flatMap((t) => typePhotos(t).slice(2)).map((src) => ({ src }));
  const out: { src: string; caption?: string }[] = [];
  for (let i = 0; out.length < limit && (i < ev.length || i < misc.length); i++) {
    if (ev[i]) out.push(ev[i]);
    if (misc[i] && out.length < limit) out.push(misc[i]);
  }
  return out;
}


