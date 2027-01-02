"use client";
import { ManualSeatPayment } from "../ManualSeatPayment";
import type { PublicVenue } from "@/lib/public-venue";
import { untilStart } from "@/lib/member-time";
import { usePublicContentPaths, usePublicEventPath } from "../PublicEventLinks";
import EventShareButton from "../EventShareButton";
import { CommunityChatLink } from "../chat/CommunityChatLink";
import { EventPhotoAlbumLink } from "../EventPhotoAlbums";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import dynamic from "next/dynamic";
import { nextPlanAfterCancellation } from "@/lib/next-plans";
import styles from "./EventPage.module.css";
import { useRouter, useSearchParams } from "next/navigation";
import { SavedSeatWatch, WaitlistOffer } from "../CommunityDiscovery";
import { isSoloEvent } from "@/lib/tribes";
import { BOLLYTECH_REF, cancellationNotice } from "@/lib/booking-cancellation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useApp } from "../AppProvider";
import { CityMismatch } from "../CityScope";
import { matchesBrowsingCity } from "@/lib/browsing-city";
import { crossCityBookingError, PROFILE_CITY_MESSAGE, CROSS_CITY_MIN_LEAD_MS } from "@/lib/cross-city-booking";
import { CONTACT_PATH, contactComplete, useAuth } from "../AuthProvider";
import { EventCard, HostAv, PageContentSkeleton, Poster, Reveal, SaveButton, WhatsAppDone } from "../ui";
import { burstFrom } from "../fx";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { recordConversionRequest, recordAudienceActivity } from "@/lib/conversion-attribution";
import { gaEvent } from "@/lib/ga4";
import { reportSiteMetric } from "@/lib/search-analytics";
import { useSeoHead } from "@/lib/useSeoHead";
import { canonicalEventTarget } from "@/lib/public-event-path";
import { eventOfferAvailability } from "@/lib/event-offer-seo";
import { type MeetEvent, addressDropAt, bookingClosesAt, bookingState, catOf, cityName, endsAt, eventUrl, eventPhase, eventSeriesKey, fmtDay, startsAt, hostTba, fmtWhen, hostNames, priceLabel, priceShort, hasFreeBooking, bookingPriceText, bookingPriceLabel, whatsappLink } from "@/lib/events";
import { CalendarButton, useLiveRefresh, useSeatStream } from "../plans";
import { isRazorpayTestUser, payForSeat, RAZORPAY_TEST_EVENT_TITLE, rupees } from "@/lib/razorpay";
import { formatSeatIcebreaker, seatIcebreaker, seatIcebreakerLimit } from "@/lib/seatIcebreakers";
import { eventAlbumPhotos, eventPageMedia } from "@/lib/eventAlbums";
import { PhotoStrip } from "../Photos";
const AreaMap = dynamic(() => import("../AreaMap").then(m => m.AreaMap), { ssr: false, loading: () => <p role="status" className="muted">Loading map…</p> });
import { areaPoint, publicAreaLabel, publicAreaMapsUrl } from "@/lib/geo";
import { WhoComing } from "../EventBits";
import { MemoryImage, usePastPhoto } from "../Diary";
import { useEventLocation, useMeetingInfo, useCompletedEventPhotos, useEventPreviewPhotos } from "@/lib/eventMedia";

type MyReq = { id: number; status: "pending" | "approved" | "waitlisted" | "declined" | "cancelled" | "attended"; party_size: number; is_complimentary?: boolean; paid_at?: string | null; paid_amount?: number | null; refund_status?: string | null; auto_closed_at?: string | null } | null;
const BOLLYTECH_PASS_KEY = "minglos-bollytech-pass";
const BOLLYTECH_PIN: [number, number] = [25.367055, 74.626289];
const BOLLYTECH_MAP = "https://www.google.com/maps/search/?api=1&query=25.367055%2C74.626289";
const BOLLYTECH_PASSES = [
  { size: 1, name: "Solo pass", note: "1 guest", paise: 99900 },
  { size: 2, name: "Table for 2", note: "2 guests · Full cover", paise: 499900 },
  { size: 4, name: "Table for 4", note: "4 guests · Full cover", paise: 999900 },
] as const;
const BOLLYTECH_PHOTOS = ["dancefloor", "friends", "toast", "coolers"].map(
  name => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/bollytech-bhilwara-20261226/${name}.webp`
);
const RIOT_ICON_PATH = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/event-riot`;
function RiotEmoji({ name }: { name: "party" | "music" | "cheers" | "sparkles" }) {
  return <img className={styles.riotEmoji} src={`${RIOT_ICON_PATH}/${name}.webp`} alt="" aria-hidden="true" width={48} height={48} decoding="async" />;
}
type BollyTechPassSize = (typeof BOLLYTECH_PASSES)[number]["size"];
type JoinMode = "review" | "instant" | "invite";

function PartyMoodboard() {
  const [active, setActive] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const labels = ["On the dance floor", "Bring your people", "A rooftop toast", "Something to sip"];
  const move = (delta: number) => setActive(index => Math.max(0, Math.min(labels.length - 1, index + delta)));
  return <div className={styles.moodboard}>
    <figure onTouchStart={event => {
      const { clientX, clientY } = event.touches[0];
      touch.current = { x: clientX, y: clientY };
    }} onTouchCancel={() => { touch.current = null; }} onTouchEnd={event => {
      if (!touch.current) return;
      const { clientX, clientY } = event.changedTouches[0];
      const dx = clientX - touch.current.x;
      const dy = clientY - touch.current.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1);
      touch.current = null;
    }}>
      <img src={BOLLYTECH_PHOTOS[active]} alt={labels[active]} loading="lazy" decoding="async" width={700} height={400}/>
    </figure>
    <div className={styles.moodThumbs} aria-label="Moodboard images">
      {labels.map((label,index) => <button key={label} type="button" aria-label={`Show ${label.toLowerCase()}`} aria-pressed={active === index} onClick={() => setActive(index)}><img src={BOLLYTECH_PHOTOS[index]} alt="" width={180} height={100} loading="lazy" decoding="async"/><span>{label}</span></button>)}
    </div>
    <div className={styles.moodControls}>
      <button type="button" className="btn btn-white btn-sm" disabled={active === 0} onClick={() => move(-1)}>Previous</button>
      <span aria-live="polite">{active + 1} / {labels.length}</span>
      <button type="button" className="btn btn-white btn-sm" disabled={active === labels.length - 1} onClick={() => move(1)}>Next</button>
    </div>
  </div>;
}

type EventHostProfile = { name: string; bio: string; photo_url: string | null };

const STATUS = {
  pending: ["⏳", "Request received", "Awaiting team approval. Check Your plans or email, including Spam."],
  approved: ["🎉", "You're in!", "Your door pass is ready. Show its QR code at the door."],
  waitlisted: ["🕒", "You're on the waiting list", "If a seat opens, check Your plans or email, including Spam."],
  declined: ["🙏", "Not this time", "This plan is full. Try another date. There's something on every day."],
  attended: ["✅", "You're checked in!", "Have the best time. We’ll remind you to rate your host after the event."],
} as const;
// any status we don't know yet shows a neutral card instead of crashing the page
const statusText = (s: string) => (STATUS as Record<string, readonly [string, string, string]>)[s] ?? ["📌", "Your request", "Check Your plans for the latest status."];

const MOBILE_STATUS: Record<string, string> = { pending: "⏳ Request sent", approved: "✅ You're in", waitlisted: "🕒 On waiting list", declined: "Not this time", attended: "✅ Checked in" };

// real events (added by hosts or the team) have keys like x123; title matching is for them only, never for sample plans
const isReal = (x: { key: string }) => /^x\d+$/.test(x.key);
const normTitle = (t: string) => t.split(" · ")[0].trim().toLowerCase();
function StartCountdown({ start }: {start:number}) {
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{
    let timer:number;
    function tick(){
      window.clearTimeout(timer);
      const time=Date.now(), remaining=start-time;
      setNow(time);
      if(remaining>0 && !document.hidden) timer=window.setTimeout(tick,Math.min(remaining,remaining%60000+50));
    }
    tick();
    document.addEventListener("visibilitychange",tick);
    return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",tick);};
  },[start]);
  const label=now===null ? "" : untilStart(start,now);
  return label ? <span className="mg-clock" role="timer">{label}</span> : null;
}

function companionMobile(value: string) {
  const phone = value.trim().replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(phone)) return "+91" + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
const samePlan = (a: MeetEvent, b: MeetEvent) =>
  a.city === b.city && (a.key === b.key || (isReal(a) && isReal(b) && normTitle(a.title) === normTitle(b.title)));

const desktopEventQuery = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";
const isDesktopEvent = () => window.matchMedia(desktopEventQuery).matches;
const serverDesktopEvent = () => false;
const phoneEventQuery = "(max-width: 767px)";
const isPhoneEvent = () => window.matchMedia(phoneEventQuery).matches;
function subscribePhoneEvent(onChange: () => void) {
  const media = window.matchMedia(phoneEventQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
// BollyTech uses the approved two-column layout on touch tablets as well as laptops.
const bollyWideQuery = "(min-width: 700px)";
const isBollyWide = () => window.matchMedia(bollyWideQuery).matches;
function subscribeBollyWide(onChange: () => void) {
  const media = window.matchMedia(bollyWideQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
function subscribeDesktopEvent(onChange: () => void) {
  const media = window.matchMedia(desktopEventQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

// Match the portrait to the title + booking card, not the browser's viewport height.
function DesktopEventHero({ children, hasPoster }: { children: React.ReactNode; hasPoster: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const hero = root.current;
    const book = hero?.querySelector<HTMLElement>("#book");
    const column = hero?.querySelector<HTMLElement>("[data-event-booking]");
    if (!hero || !book || !column || !hero.querySelector('img[src*="/template-covers/vision-board/"]')) return;
    let raf = 0;
    const fit = () => {
      const available = hero.clientWidth;
      const height = book.getBoundingClientRect().bottom - column.getBoundingClientRect().top;
      if (!available || height <= 0) return;
      // Keep enough room for the form even on narrower laptop displays.
      const width = Math.round(Math.min(available * 0.46, height * 3 / 4));
      if (hero.style.getPropertyValue("--event-portrait-width") !== width + "px")
        hero.style.setProperty("--event-portrait-width", width + "px");
    };
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
    fit();
    const resize = new ResizeObserver(schedule);
    resize.observe(hero); resize.observe(book); resize.observe(column);
    return () => { resize.disconnect(); cancelAnimationFrame(raf); };
  }, [hasPoster]);
  return <div ref={root} className={styles.desktopHero} data-has-poster={hasPoster}>{children}</div>;
}

export default function EventPage({ eventId, initialSummary, publicVenue }: { eventId?: string; initialSummary?: React.ReactNode; publicVenue?: PublicVenue | null }) {
  const params = useSearchParams();
  const id = eventId ?? params.get("id") ?? "";
  const auth = useAuth();
  return <EventDetails key={JSON.stringify([id, auth.me?.id])} rawId={id} indexed={!!eventId} initialSummary={initialSummary} publicVenue={publicVenue} invitationToken={params.get("invite") ?? ""} />;
}

function EventDetails({ rawId, indexed, initialSummary, publicVenue, invitationToken }: { rawId: string; indexed: boolean; initialSummary?: React.ReactNode; publicVenue?: PublicVenue | null; invitationToken: string }) {
  const [informationTab, setInformationTab] = useState("details");
  const phoneEvent = useSyncExternalStore(subscribePhoneEvent, isPhoneEvent, serverDesktopEvent);
  useEffect(() => {
    const sync = () => {
      if (["#where", "#host", "#going"].includes(location.hash)) setInformationTab("plan");
      else if (location.hash === "#before") setInformationTab("faqs");
      else if (["#photos", "#preview-photos", "#phone-agenda"].includes(location.hash)) setInformationTab("details");
    };
    sync(); window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const standardDesktop = useSyncExternalStore(subscribeDesktopEvent, isDesktopEvent, serverDesktopEvent);
  const bollyWide = useSyncExternalStore(subscribeBollyWide, isBollyWide, serverDesktopEvent);
  const desktop = rawId === BOLLYTECH_REF ? bollyWide : standardDesktop;
  const { ready, customLoaded, catalogError, city: browsingCity, byId, upcoming, today, addRequest, toast, confirm, showPlanReaction } = useApp();
  const auth = useAuth();
  const router = useRouter();

  // Old link to a past date? Show the next date of the same plan.
  const e = useMemo(() => {
    const found = byId(rawId);
    if (found) return found;
    const key = rawId.replace(/-\d{8}$/, "");
    return upcoming.find((x) => `${x.key}-${x.city}` === key);
  }, [rawId, byId, upcoming]);
  const publicPath = usePublicEventPath(rawId);
  const { hosts: hostPaths, events: eventPaths } = usePublicContentPaths();
  const pathFor = (plan: MeetEvent) => eventPaths[plan.id] ?? eventUrl(plan);
  useEffect(() => {
    if (!rawId) return;
    const target = canonicalEventTarget(CONFIG.siteUrl, publicPath, location.href);
    if (target) location.replace(target);
  }, [rawId, publicPath]);
  const hostId = e?.hostId;
  const [hostLookup, setHostLookup] = useState<{ id: number; profile: EventHostProfile | null } | null>(null);
  useEffect(() => {
    if (!hostId || !auth.client) return;
    let active = true;
    Promise.resolve(auth.client.from("host_profiles").select("name,bio,photo_url").eq("id", hostId).maybeSingle())
      .then(({ data, error }) => {
        if (active) setHostLookup({ id: hostId, profile: error ? null : data });
      })
      .catch(() => { if (active) setHostLookup({ id: hostId, profile: null }); });
    return () => { active = false; };
  }, [auth.client, hostId]);
  const currentHost = hostLookup?.id === hostId ? hostLookup : null;
  useEffect(() => {
    if (!e || !customLoaded || window.location.hash !== "#more-dates-heading") return;
    document.getElementById("more-dates-heading")?.scrollIntoView({ block: "start" });
  }, [e, customLoaded]);

  const [counts, setCounts] = useState<{ approved_seats: number; waitlisted: number; interested: number } | null>(null);
  const [mapOpen,setMapOpen] = useState(false);
  const eventRef=e?.id;
  const analyticsAuthId=auth.session?.user.id??null;
  const eventCity=e?.city;
  useEffect(()=>{
    if(!auth.ready || !auth.client || !eventRef || !eventCity) return;
    const record=()=>recordAudienceActivity(auth.client,analyticsAuthId,location.pathname,"event","view",eventRef,eventCity);
    record();
    document.addEventListener("visibilitychange",record);
    return ()=>document.removeEventListener("visibilitychange",record);
  },[auth.ready,auth.client,analyticsAuthId,eventRef,eventCity]);
  const trackJoin=()=>{
    if(auth.ready && eventRef && eventCity) recordAudienceActivity(auth.client,analyticsAuthId,location.pathname,"event","join",eventRef,eventCity);
  };
  const memberId=auth.me?.id;
  const [hostBookingCheck,setHostBookingCheck]=useState<{key:string;blocked:boolean}|null>(null);
  const hostCheckKey=memberId && eventRef ? memberId+":"+eventRef : "";
  useEffect(()=>{
    if(!auth.client||!hostCheckKey||!eventRef||!auth.me?.is_host)return;
    let active=true;
    void auth.client.rpc("my_event_staff",{p_ref:eventRef}).then(({data,error})=>{
      if(active&&!error)setHostBookingCheck({key:hostCheckKey,blocked:data===true});
    });
    return()=>{active=false;};
  },[auth.client,hostCheckKey,eventRef,auth.me?.is_host]);
  const hostGuestBlocked=hostBookingCheck?.key===hostCheckKey && hostBookingCheck.blocked;
  // tab title ("Introverts' Dinner · Jaipur · minglos"), description and Google's event data (area and city only)
  useSeoHead(e && !indexed ? { title: `${e.title} · ${cityName(e.city)} · ${CONFIG.brand}`,
    canonical: publicPath.startsWith("/e/") ? CONFIG.siteUrl + publicPath : undefined } : null);
  const [paymentOpen,setPaymentOpen]=useState(false);
  const [testPaymentBusy, setTestPaymentBusy] = useState(false);
  const [testPaymentError, setTestPaymentError] = useState("");
  const [testPaymentPlan, setTestPaymentPlan] = useState<string | null>(null);
  const testEvent = IS_STAGING && e?.title === RAZORPAY_TEST_EVENT_TITLE;
  const testUser = isRazorpayTestUser(auth.session?.user.email);
  useEffect(() => {
    if (!testEvent || !testUser || !eventRef || !auth.client) return;
    let active = true;
    void auth.client.functions.invoke("payments", { body: { action: "test-availability", plan_ref: eventRef } })
      .then(({ data, error }) => { if (active && !error && data?.available === true) setTestPaymentPlan(eventRef); })
      .catch(() => {});
    return () => { active = false; };
  }, [testEvent, testUser, eventRef, auth.client]);
  const [passSize, setPassSize] = useState<BollyTechPassSize>(1);
  useEffect(() => {
    if (eventRef !== BOLLYTECH_REF) return;
    try {
      const savedSize = Number(sessionStorage.getItem(BOLLYTECH_PASS_KEY));
      if (savedSize === 1 || savedSize === 2 || savedSize === 4) setPassSize(savedSize);
    } catch {}
  }, [eventRef]);
  function selectPass(size: BollyTechPassSize) {
    setPassSize(size);
    try { sessionStorage.setItem(BOLLYTECH_PASS_KEY, String(size)); } catch {}
  }
  const [joinMode, setJoinMode] = useState<JoinMode>("review");
  useEffect(() => {
    if (!auth.client || !eventRef?.startsWith("x")) return;
    let current = true;
    void auth.client.rpc("event_signup_mode", { p_ref: eventRef }).then(({ data }) => {
      if (current) setJoinMode(data === "invite" || data === "instant" ? data : "review");
    });
    return () => { current = false; };
  }, [auth.client, eventRef]);
  const inviteToken = rawId === BOLLYTECH_REF && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invitationToken) ? invitationToken : "";
  const inviteMode = rawId === BOLLYTECH_REF && !!invitationToken;
  const [inviteInfo, setInviteInfo] = useState<{valid:boolean; remaining:number} | null>(null);
  const [inviteOpened, setInviteOpened] = useState(false);
  const [inviteFailed, setInviteFailed] = useState(false);
  useEffect(() => {
    setInviteInfo(null); setInviteFailed(false);
    if (!inviteToken || !auth.client) return;
    let active=true;
    void auth.client.rpc("bollytech_invitation_status", {p_token:inviteToken}).then(({data,error})=>{if(active){if(error || !data)setInviteFailed(true);else setInviteInfo(data);}},()=>{if(active)setInviteFailed(true);});
    return ()=>{active=false;};
  }, [auth.client,inviteToken]);
  const [myReq, setMyReq] = useState<MyReq>(null);
  const [attemptCount,setAttemptCount] = useState(0);
  const [checkedBooking, setCheckedBooking] = useState<string | null>(null);
  const [bookingEngaged, setBookingEngaged] = useState(false);
  const [pos, setPos] = useState<number | null>(null);
  const [name, setName] = useState(""); const [ice, setIce] = useState(""); const [friend, setFriend] = useState(false);
  const [friendName, setFriendName] = useState("");
  const [friendMobile, setFriendMobile] = useState("");
  const [requestError, setRequestError] = useState("");
  const [busy, setBusy] = useState(false);
  const bookingLock = useRef(false);
  const cancelLock = useRef(false);
  const [cancelling, setCancelling] = useState(false);
  const [waText, setWaText] = useState<string | null>(null);
  // Hide the floating booking shortcut whenever its target is already visible.
  const [bookOnScreen, setBookOnScreen] = useState(true);
  const [clock, setClock] = useState(() => Date.now());
  const previews = useEventPreviewPhotos(e?.id ?? null, !!e?.startInstant && eventPhase(e, clock) !== "ended");
  const completedPhotos = useCompletedEventPhotos(e?.id ?? null, !!e && eventPhase(e, clock) === "ended");
  const { photoFor } = usePastPhoto(e && eventPhase(e, clock) === "ended" ? e.city : undefined);
  useEffect(() => {
    if (!e) return;
    const nearbyDeadlines = upcoming
      .filter(plan => plan.city === e.city && (plan.day <= e.day + 7 || samePlan(e, plan)) && bookingState(plan, clock) === "open")
      .map(bookingClosesAt);
    const travelDeadline = auth.me?.city_slug && auth.me.city_slug !== e.city ? [new Date(startsAt(e).getTime() - CROSS_CITY_MIN_LEAD_MS)] : [];
    const next = [startsAt(e), endsAt(e), bookingClosesAt(e), addressDropAt(e), ...nearbyDeadlines, ...travelDeadline]
      .map(date => date.getTime()).filter(at => at > clock).sort((a, b) => a - b)[0];
    if (!next) return;
    const timer = window.setTimeout(() => setClock(Date.now()), Math.max(50, next - Date.now() + 80));
    return () => window.clearTimeout(timer);
  }, [e, clock, upcoming, auth.me?.city_slug]);
  useEffect(() => {
    if (!indexed || !e || e.id !== rawId || !counts) return;
    const node = document.getElementById("public-event-schema");
    if (!node?.textContent) return;
    try {
      const data = JSON.parse(node.textContent);
      if (data["@id"] !== CONFIG.siteUrl + publicPath + "#event") return;
      if (!data.offers) return;
      const availability = eventOfferAvailability(e.seats, counts.approved_seats, bookingState(e, clock) === "open");
      if (availability) data.offers.availability = availability;
      else delete data.offers.availability;
      node.textContent = JSON.stringify(data).replace(/</g, "\\u003c");
    } catch { /* Never emit guessed or duplicate schema. */ }
  }, [indexed, e, rawId, counts, clock, publicPath]);
  useLayoutEffect(() => {
    setBookOnScreen(true);
    const el = document.getElementById("book"); if (!el || !("IntersectionObserver" in window)) return;
    // Both event layouts use a single shortcut; hide it as soon as the form
    // or footer enters the viewport, including the first paint of a new event.
    const footer = document.querySelector("footer.site-footer");
    const visible = new Set<Element>();
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setBookOnScreen(visible.size > 0);
    });
    io.observe(el); if (footer) io.observe(footer);
    return () => io.disconnect();
  }, [e?.id, rawId, ready, desktop, browsingCity]);

  // Don't display guessed availability or allow a request until live counts have loaded.
  const [countsError, setCountsError] = useState(false);
  const [countRevision, setCountRevision] = useState(0);
  useEffect(() => {
    if (!eventRef || !auth.client) return;
    let alive = true;
    auth.client.rpc("plan_counts", { p_refs: [eventRef] }).then(({ data, error }) => {
      if (alive) { setCounts(data?.[0] ?? null); setCountsError(!!error || !data?.[0]); }
    }, () => { if (alive) setCountsError(true); });
    return () => { alive = false; };
  }, [eventRef, auth.client, countRevision]);
  const [bookingError, setBookingError] = useState(false);
  const generation = useRef(0);
  const loadMine = useCallback(() => {
    if (!eventRef || !auth.client || !memberId) { setMyReq(null); setAttemptCount(0); return; }
    const seq = ++generation.current;
    auth.client.from("plan_requests").select("id,status,party_size,paid_at,paid_amount,refund_status,auto_closed_at,is_complimentary").eq("plan_ref", eventRef).eq("user_id", memberId).order("id",{ascending:false}).limit(3)
      .then(({ data, error }) => { if (seq !== generation.current) return; setBookingError(!!error); if (!error) { const list=data??[]; setMyReq((list.find(r=>r.status!=="cancelled" && (eventRef!==BOLLYTECH_REF || r.status!=="declined"))??list[0]??null) as MyReq); setAttemptCount(list.length); setCheckedBooking(eventRef); } }, () => { if (seq === generation.current) setBookingError(true); });
  }, [eventRef, auth.client, memberId]);
  useEffect(() => {
    loadMine();
    if (auth.me?.display_name && auth.me.display_name !== "New member") setName((n) => n || auth.me!.display_name);
  }, [loadMine, auth.me?.display_name]);
  const refreshBooking = useCallback(() => { loadMine(); setCountRevision(n => n+1); }, [loadMine]);
  useLiveRefresh(refreshBooking, 60000);
  useSeatStream(refreshBooking);
  useEffect(() => {
    let active = true;
    setPos(null);
    if (myReq?.status === "waitlisted" && auth.client && e) auth.client.rpc("my_waitlist_position", { p_plan_ref: e.id }).then(({ data }) => { if (active) setPos(data ?? null); });
    return () => { active = false; };
  }, [myReq, auth.client, e]);

  // real events (x…) come from the database: wait for them before saying "not found"
  if ((!e || !browsingCity) && catalogError) return <section className="wrap page-hero" role="alert"><h1>Meetup details couldn’t load</h1><button type="button" className="btn btn-sun" onClick={() => location.reload()}>Retry</button></section>;
  if (!ready || !browsingCity || (!e && !!rawId && !customLoaded)) return <>{initialSummary && <noscript>{initialSummary}</noscript>}<div data-page-pending="true" className="wrap" style={{ padding: "32px 0 60px" }}><PageContentSkeleton /></div></>;
  if (!e) return (
    <section className="wrap page-hero">
      <h1>This plan has <span className="serif">wandered off.</span></h1><p>It may have finished or been renamed.</p>
      <div style={{ marginTop: 24 }}><Link className="btn btn-sun" href="/events/">See what&apos;s on →</Link></div>
    </section>
  );

  if (!inviteMode && !matchesBrowsingCity(browsingCity, e.city)) return <CityMismatch targetCity={e.city} />;

  const phase = eventPhase(e, clock);
  const ended = phase === "ended";
  const bolly = !ended && e.id === BOLLYTECH_REF;
  const simpleEvent = e.id !== BOLLYTECH_REF && rawId !== BOLLYTECH_REF;
  const pastPhoto = ended ? photoFor(e) : null;
  const city = cityName(e.city);
  const pt = areaPoint(e.area, e.city);
  const cat = catOf(e.cat);
  const hosts = e.hosts.map((h) => ({ name: h, color: "#D8C59D", bio: `Verified ${CONFIG.brand} host.` }));
  const media = ended ? null : eventPageMedia(e.id);
  const recap = eventAlbumPhotos(e.id);
  const gallery = ended ? [...new Set([...recap, ...completedPhotos])] : media?.pastPhotos ?? [];
  const left = counts ? Math.max(0, e.seats - counts.approved_seats) : e.left;
  const full = left === 0 || (bolly && (left < passSize || (counts?.waitlisted ?? 0) > 0));
  const inviteFull = left < 1 || (counts?.waitlisted ?? 0) > 0;
  const bookingLoading = !auth.ready || (!!auth.session && checkedBooking !== e.id) || (!!auth.client && !counts);
  const accountUnavailable = auth.ready && !!auth.session && !auth.me;
  const travelError = auth.me ? crossCityBookingError(auth.me.city_slug, e.city, startsAt(e).getTime(), clock) : null;
  const retryBooking = () => { setCountsError(false); if (accountUnavailable) void auth.refreshMe(); refreshBooking(); };
  // real events close for requests at their booking deadline; sample plans once their day has passed
  // Direct QA checkout is intentionally excluded from customer Discovery. Open only the exact staging fixture for the authenticated test user after the test-only backend confirms availability; retain the stored cutoff.
  const razorpayTest = testEvent && testUser && e.id === "x1368-ahmedabad-20270109" && testPaymentPlan === e.id;
  const freeStagingQa = IS_STAGING && testUser && e.id === "x1369-ahmedabad-20270102" && e.title === "QA Free E2E - STAGING ONLY" && e.verified === true && hasFreeBooking(e);
  const state = (razorpayTest || freeStagingQa) && phase === "upcoming" && clock < bookingClosesAt(e).getTime() ? "open" : bookingState(e, clock);
  const closed = state !== "open";
  const closedTitle = phase === "live" ? "This event is live" : "Registration closed";
  const closedText = phase === "live" ? "The event is underway, so we can’t accept bookings now." : "This event is no longer accepting requests.";
  const series = eventSeriesKey(e);
  const moreDates = upcoming.filter(x => x.id !== e.id && bookingState(x, clock) === "open" && eventSeriesKey(x) === series)
    .sort((a, b) => +startsAt(a) - +startsAt(b));
  const nextDate = upcoming.filter(x => x.id !== e.id && x.date > e.date && samePlan(e, x) && bookingState(x, clock) === "open")
    .sort((a, b) => +startsAt(a) - +startsAt(b))[0];
  const otherSeries = new Map<string, MeetEvent>();
  for (const plan of upcoming) {
    if (plan.city !== e.city || plan.day > e.day + 7 || bookingState(plan, clock) !== "open") continue;
    const key = eventSeriesKey(plan);
    if (key !== series && !otherSeries.has(key)) otherSeries.set(key, plan);
    if (otherSeries.size === 4) break;
  }
  const others = [...otherSeries.values()];
  const paid = e.priceType !== "free" && e.price > 0;
  const closedAttempt = myReq?.status === "cancelled" || (e.id === BOLLYTECH_REF && myReq?.status === "declined");
  const rejoinLimit = bolly && closedAttempt && attemptCount >= 3;
  const adminGuestBlocked = !!auth.team;
  const freeBooking = hasFreeBooking(e);
  const manual = paid && !testEvent;
  const needsPay = !!myReq && myReq.status === "approved" && !myReq.paid_at && !myReq.is_complimentary && paid;
  const payNote = e.priceType === "reservation" ? "Food and drinks are ordered separately." : e.priceType === "per person" ? "Covers everything listed in the plan." : e.priceType === "estimate" ? "Final inclusions and price shared before you pay." : "";
  const due = (size: number) => rupees(e.price * size * 100);
  const openTestPayment = async () => {
    if (!razorpayTest || !needsPay || closed || testPaymentBusy || !myReq || !auth.client) return;
    setTestPaymentBusy(true);
    setTestPaymentError("");
    try {
      const result = await payForSeat(auth.client, { plan_ref: e.id, request_id: myReq.id, party_size: myReq.party_size });
      if (result.seat) refreshBooking();
    } catch (error) {
      setTestPaymentError(error instanceof Error ? error.message : "Payment status is unavailable. Check Your Plans.");
    } finally {
      setTestPaymentBusy(false);
    }
  };
  const audience = e.audience === "women" ? "Women only" : e.audience === "men" ? "Men only" : null;
  const seatsLabel = !closed && (!auth.client || counts) ? (left === 0 ? "Waitlist open" : `${left} of ${e.seats} seats left`) : null;
  const bookingSummary = [audience, seatsLabel].filter(Boolean).join(" · ");
  const bookingDeadline = !closed && e.bookingClosesAt
    ? `Requests close ${e.bookingClosesAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}`
    : null;
  const endDay = endsAt(e).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
  const overnight = startsAt(e).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) !== endsAt(e).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  const endLabel = e.end ? ` – ${overnight ? endDay + " " : ""}${e.end}` : "";
  const venueReleased = clock >= addressDropAt(e).getTime();
  const spotTiming = venueReleased ? "" : ` Exact details are scheduled for ${fmtWhen(addressDropAt(e))}.`;
  const locationAccess = JSON.stringify([myReq?.status, !!myReq?.paid_at, !!myReq?.is_complimentary, myReq?.refund_status, venueReleased]);

  const iceQuestion = seatIcebreaker(e);
  const soloOnly=isSoloEvent(e);
  const friendUnavailable = soloOnly || e.seats < 2 || left === 1;

  async function request(ev: React.FormEvent) {
    ev.preventDefault();
    trackJoin();
    if (!e || bookingLoading || countsError || bookingError || bookingLock.current || cancelLock.current) return;
    bookingLock.current = true;
    try {
    setRequestError("");
    if (friendUnavailable && friend) return setRequestError(soloOnly?"Come Alone Club is one seat per booking. Uncheck the friend option.":"Only one seat is available. Uncheck the friend option to continue.");
    if (closed) return toast("Requests for this plan are closed.");
    if (adminGuestBlocked) return setRequestError("Admin accounts cannot join events as guests. Use Admin Desk.");
    if (hostGuestBlocked) return setRequestError("Hosts cannot join their assigned event as guests. Open Host Desk.");
    if (rejoinLimit) return setRequestError("You have used both rejoin attempts.");
    if (travelError) return setRequestError(travelError);
    if (auth.enabled && !auth.requireLogin(e.id === rawId ? publicPath : eventUrl(e))) return;
    const icebreaker = bolly ? null : formatSeatIcebreaker(iceQuestion, ice);
    if (!bolly && !icebreaker) return setRequestError("Answer the question before sending your request.");
    const companionName = friend ? friendName.trim() : null;
    const companionPhone = friend ? companionMobile(friendMobile) : null;
    if (friend && !companionName) return setRequestError("Enter your friend’s full name.");
    if (friend && !companionPhone) return setRequestError("Enter a valid mobile number for your friend.");
    const submitBtn = (ev.currentTarget as HTMLFormElement).querySelector("button[type=submit]");
    if (auth.enabled) {
      if (!auth.client || !auth.me) return toast("Still loading your account. Try again in a second.");
      setBusy(true);
      const member = await auth.refreshMe();
      setBusy(false);
      if (!member?.setup) return setRequestError("Could not check your contact details. Please retry.");
      const currentTravelError = crossCityBookingError(member.city_slug, e.city, startsAt(e).getTime(), Date.now());
      if (currentTravelError) return setRequestError(currentTravelError);
      if (!contactComplete(member)) {
        auth.rememberNext(e.id === rawId ? publicPath : eventUrl(e));
        router.push(CONTACT_PATH + "&booking=1");
        return;
      }
      if (friend && !full) {
        setBusy(true);
        const { data, error } = await auth.client.rpc("plan_counts", { p_refs: [e.id] });
        setBusy(false);
        if (error || !data?.[0]) return setRequestError("Couldn’t verify availability. Please retry.");
        setCounts(data[0]);
        if (e.seats - data[0].approved_seats < 2) return setRequestError("Two seats are no longer available. Change to one seat if available, or choose another date.");
      }
      // Requests are free; approval is required before checkout.
      setBusy(true);
      const row = { party_size: bolly ? passSize : friend ? 2 : 1, icebreaker, status: full ? "waitlisted" : "pending",
        companion_name: companionName, companion_phone: companionPhone, ...(bolly ? { bollytech_pass_size: passSize } : {}) };
      // asked before (and cancelled)? re-send that request instead of creating a duplicate
      if (myReq && !closedAttempt) { loadMine(); return toast("You already requested this plan. Status refreshed."); }
      const res = myReq && !bolly
        ? await auth.client.from("plan_requests").update(row).eq("id", myReq.id).eq("status", "cancelled").select("id,status,party_size").maybeSingle()
        : await auth.client.from("plan_requests").insert({ ...row, plan_ref: e.id }).select("id,status,party_size").single();
      if (res.error?.code === "23505" || (!res.error && !res.data)) {
        loadMine();
        return toast("Your request already exists or changed in another tab. Status refreshed.");
      }
      setBusy(false);
      if (res.error) return setRequestError("Couldn't send your request: " + res.error.message);
      generation.current++;
      burstFrom(submitBtn, full ? ["⏳", "✨", "🙌"] : ["🎉", "🥳", "✨", "💖", "🍕"]);
      let latest = res.data as MyReq;
      if(latest && (latest.status==="pending" || latest.status==="waitlisted")){
        const fresh=await auth.client.from("plan_requests").select("id,status,party_size,paid_at").eq("id",latest.id).maybeSingle();
        if(fresh.data)latest=fresh.data as MyReq;
      }
      setMyReq(latest);
      if (bolly) setAttemptCount(n=>Math.min(n+1,3));
      if (bolly) { try { sessionStorage.removeItem(BOLLYTECH_PASS_KEY); } catch {} }
      if(latest?.status==="approved" && paid && !latest.paid_at)setPaymentOpen(!bolly);
      reportSiteMetric("event", "booking_request");
      gaEvent("seat_request",e.city);
      if (closedAttempt) gaEvent("seat_rebook",e.city);
      if (res.data?.id) recordConversionRequest(auth.client, res.data.id);
      toast(latest?.status==="approved" ? paid ? "Registered · Complete payment" : "Seat confirmed ✓" : latest?.status === "waitlisted" ? "You’re on the waitlist ✓" : manual ? "Booking request received. Check Your Plans, WhatsApp or email after approval." : "Request received ✓");
      return;
    }
    const what = full ? `a place on the waiting list${friend ? " (2 people)" : ""}` : friend ? "2 seats" : "a seat";
    const companion = friend ? `\nFriend: ${companionName} · ${companionPhone}` : "";
    const msg = `Hi! I'd like ${what} at *${e.title}* on ${fmtDay(e.date)}, ${e.time} (${e.area}, ${city}).\n\nName: ${name}${companion}\n\n${icebreaker}\n\nRef: ${e.id}`;
    addRequest({ id: e.id, name, friend, at: Date.now() });
    setWaText(msg);
    toast("Saved to Your plans ✓");
    } catch { setRequestError("Couldn’t send your request. Check your connection and retry."); }
    finally { bookingLock.current = false; setBusy(false); }
  }

  async function claimInvitation() {
    if (!e) return;
    trackJoin();
    if (travelError) return setRequestError(travelError);
    if (!inviteToken || !inviteInfo?.valid || inviteInfo.remaining < 1 || bookingLock.current || cancelLock.current || closed || inviteFull || adminGuestBlocked || hostGuestBlocked || bookingLoading || countsError || bookingError) return;
    const next=publicPath + (publicPath.includes("?")?"&":"?") + "invite=" + encodeURIComponent(inviteToken);
    if (!auth.requireLogin(next)) return;
    if (!auth.client || !auth.me) return toast("Still loading your account. Please retry.");
    bookingLock.current=true; setBusy(true); setRequestError("");
    try {
      const member=await auth.refreshMe();
      if(!member?.setup){setRequestError("Could not check your account. Please retry.");return;}
      const currentTravelError = crossCityBookingError(member.city_slug, e.city, startsAt(e).getTime(), Date.now());
      if(currentTravelError){setRequestError(currentTravelError);return;}
      if(!contactComplete(member)){auth.rememberNext(next);router.push(CONTACT_PATH+"&booking=1");return;}
      const {data,error}=await auth.client.rpc("claim_bollytech_invitation",{p_token:inviteToken});
      if(error || !data){setRequestError(error?.message ?? "Could not submit your invitation request. Please retry.");return;}
      recordConversionRequest(auth.client, Number(data));
      refreshBooking();
      toast("Creator pass requested. Shivang or the Minglos team will review it.");
    } catch {setRequestError("Connection interrupted. Please retry to check your booking.");}
    finally {bookingLock.current=false;setBusy(false);}
  }

  async function cancel() {
    if (!myReq || !auth.client || !e || cancelLock.current || bookingLock.current) return;
    cancelLock.current = true;
    setCancelling(true);
    try {
    let cancellationReason: string | null = null;
    const ok = await confirm({ reason: v=>{cancellationReason=v;}, title: myReq.status === "approved" ? "Give up your seat?" : "Cancel your request?", danger: true, ok: "Yes, cancel", cancel: "Keep my spot",
      body: `${e.title} · ${fmtDay(e.date)}.${cancellationNotice(myReq, e.priceType, e.id)}` });
    if (!ok) return;
    const { data, error } = await auth.client.from("plan_requests").update({ status: "cancelled", cancellation_reason:cancellationReason }).eq("id", myReq.id).eq("status", myReq.status).select("id");
    if (error) return toast("Couldn't cancel: " + error.message);
    if (!data?.length) { loadMine(); return toast("Your booking changed. Status refreshed; cancellation was not confirmed."); }
    generation.current++;
    gaEvent("seat_cancel",e.city);
    setMyReq({ ...myReq, status: "cancelled" });
    refreshBooking();
    if (myReq.is_complimentary) toast("Invitation cancelled. No payment or refund is due.");
    else if (bolly) toast("Booking cancelled. Check Your Plans for the payment review.");
    else showPlanReaction({ kind: "cancelled", nextPlan: nextPlanAfterCancellation(upcoming, e) });
    } catch { toast("Couldn’t cancel. Check your connection and retry."); }
    finally { cancelLock.current = false; setCancelling(false); }
  }

  const showStatus = myReq && !closedAttempt;
  const lapsed = !!myReq && (!!myReq.auto_closed_at || (state === "ended" && (myReq.status === "pending" || myReq.status === "waitlisted")));

  const bookingCta = bookingError || countsError || accountUnavailable ? "Check booking" : bookingLoading ? "Checking availability…" : showStatus
    ? lapsed ? "Request closed" : needsPay ? bolly ? "Complete payment" : manual ? "Payment instructions" : e.verified === true && !closed ? "Pay to confirm" : "View request" : MOBILE_STATUS[myReq.status] ?? "View request"
    : adminGuestBlocked ? "Admin only" : hostGuestBlocked ? "Host only" : rejoinLimit ? "Rejoin limit reached" : closed ? closedTitle : travelError ? "Booking unavailable" : inviteMode ? "View invitation" : full ? "Join waiting list" : auth.enabled && !auth.session ? "Sign in to request" : freeBooking ? "Request a free seat" : e.id==="x1139-bhilwara-20261226"?"Join · ₹0 now":"Request · ₹0 now";

  const [title, ...subtitleParts] = e.title.split(" · ");
  const subtitle = subtitleParts.join(" · ");
  const galleryLabel = media?.pastLabel ?? `Photos from ${e.title}`;
  const previewStrip = !ended && (bolly ? <PartyMoodboard/> : previews.length > 0 && <PhotoStrip photos={previews.map(src=>({src}))} label="Event preview photos" />);
  const photoStrip = gallery.length > 0 && <PhotoStrip photos={gallery.map((src) => ({ src }))} label={galleryLabel} />;
  const visionBoardDetails = !ended && e.id === "x1133-bhilwara-20261224";
  const introText = bolly ? e.blurb.split("\n")[0] : visionBoardDetails
    ? e.blurb.replace("Your ₹999 ticket includes a canvas, photos for your vision board, Fevicol (glue), all other craft materials, snacks and beverages. ", "")
    : e.blurb;
  const workshopInclusions = visionBoardDetails && (
    <section className={styles.workshopInclusions} aria-labelledby="workshop-inclusions-title">
      <figure className={styles.workshopPhoto}>
        <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/vision-board-workshop-inspiration.webp`}
          alt="Vision board collage with cut-out photographs, craft supplies, snacks and drinks"
          width={960} height={720} loading="lazy" decoding="async" />
        <figcaption>Workshop inspiration · illustrative image</figcaption>
      </figure>
      <div className={styles.workshopCopy}>
        <h3 id="workshop-inclusions-title">What’s included in ₹{e.price.toLocaleString("en-IN")}</h3>
        <ul>
          <li>Canvas for your vision board</li>
          <li>Photos and collage materials</li>
          <li>Fevicol and all craft supplies</li>
          <li>Snacks and beverages</li>
          <li>Your finished vision board to take home</li>
        </ul>
        <p>Just bring yourself. All materials are provided.</p>
      </div>
    </section>
  );
  const agenda = e.steps.length > 0 && (
    <ol className="timeline">
      {e.steps.map((step, i) => (
        <motion.li key={step} initial={{ opacity: 0, x: -16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.12 }}>
          <b>{step}</b>
        </motion.li>
      ))}
    </ol>
  );
  const whoComing = !ended && (
    <details className={styles.disclosure} id="going" open>
      <summary>Who&apos;s coming</summary>
      <WhoComing planRef={e.id} />
    </details>
  );
  const arrivalNote = "Meetups are for ages 18 and up. Arrive 10 minutes early.";
  // An announced host is not a verified host account. Show only public event information
  // until an active host profile is assigned; do not invent a profile or grant access.
  const announcedHost = hostTba(e) ? e.publicHostName : undefined;
  const hostDetails = announcedHost ? (
    <div className={styles.hostPreview}>
      <span className={styles.hostInitial} aria-hidden="true">{announcedHost.slice(0, 1).toUpperCase()}</span>
      <div><h3>{announcedHost}</h3><p className="muted">Event host · {city}</p><p className={styles.hostPreviewNote}>Full host profile coming soon.</p></div>
    </div>
  ) : !hostTba(e) && (e.hostId ? <RealHost key={`${e.id}:${e.hostId}`} id={e.hostId} planRef={e.id} profile={currentHost?.profile ?? null} loading={!!auth.client && !currentHost} /> : hosts.map((h: any) => (
        <Reveal key={h.name} className="host-row" style={{ marginBottom: 14 }}>
          <HostAv h={h} />
          <div><span className="eyebrow">{CONFIG.brand} host · verified</span><h3>{h.name} {e.hostId && <span className="verified" aria-label="Host profile available">✓</span>}</h3><p className="muted">{h.bio}</p></div>
        </Reveal>
      )));
  const heading = (
    <div className={`ev-head ${styles.heading}`}>
      <div>
        <>{bolly && <p className={styles.bollyCity}>{city}</p>}</>
        <div className={styles.riotTitle}><motion.h1 initial={false} animate={{ opacity: 1, y: 0 }}>{bolly ? <>{title}{subtitle && <><br/><span className={styles.bollyTitleHighlight}>{subtitle}</span></>}</> : desktop ? title : e.title}</motion.h1>{bolly && <RiotEmoji name="party"/>}</div>
        {bolly ? <p className={styles.subtitle}>Bollywood × Tech House</p> : desktop && subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        {phase === "upcoming" && <StartCountdown start={startsAt(e).getTime()} />}
        {phase !== "upcoming" && <span className={`event-phase-pill ${phase}`} role="status">{phase === "live" ? <><i aria-hidden="true" />Live · {closed ? "booking closed" : "booking open"}</> : "Ended"}</span>}
        <div className={`${styles.facts} mg-event-facts`}>
          <div><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
            <span>{fmtDay(e.date)} · {e.time}{endLabel}</span></div>
          <div><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
            {bolly ? <a className={styles.bollyVenueLink} href={BOLLYTECH_MAP} target="_blank" rel="noopener noreferrer">Spectrum Restro &amp; Bar</a> : <span>{publicAreaLabel(e.area, city)}</span>}</div>
        </div>
        {simpleEvent && <div className={styles.referenceSummary} aria-label="Event summary">
          <div><small>When</small><b>{fmtDay(e.date)}</b><span>{e.time}{endLabel}</span></div>
          <div><small>Where</small><b>{publicAreaLabel(e.area, city)}</b><span>{city}</span></div>
          <div><small>Group</small><b>{phase === "live" ? "Live now" : ended ? "Event ended" : bookingLoading ? "Checking availability…" : full ? "Full" : "Group forming"}</b>{bookingSummary && <span>{bookingSummary}</span>}</div>
          <div><small>Price</small><b>{bookingPriceText(e)}</b><span>{bookingPriceLabel(e)}</span></div>
        </div>}
        <div className="meta" style={{ marginTop: 8 }}>
          {hostTba(e) ? <span className="host-tba">🎙️ {announcedHost ? <>Hosted by <a className={styles.hostNameLink} href="#host">{announcedHost}</a></> : "Host not confirmed yet"}</span> : <>
          <div className={styles.headingAvatars} aria-hidden="true">
            {currentHost?.profile ? <HostAv h={{ ...currentHost.profile, color: "#D8C59D" }} /> : hosts.map(h => <HostAv key={h.name} h={h} />)}
          </div>
          hosted by {e.hostId ? <Link href={hostPaths[e.hostId] ?? `/host-profile/?id=${e.hostId}`} style={{ fontWeight: 800, textDecoration: "underline" }}>{hostNames(e)}</Link> : <b>{hostNames(e)}</b>}{e.hostId && <span className="verified" aria-label="Host profile available">✓</span>}</>}
        </div>
      </div>
    </div>
  );
  const poster = ended ? (pastPhoto && <div className="ev-hero">
    <MemoryImage className={styles.memoryPhoto} src={pastPhoto} alt={`Photo from ${e.title}`} loading="lazy" />
  </div>) : (
      <motion.div className="ev-hero" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }}>{bolly ? <a className={styles.riotPoster} href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/bollytech-bhilwara-20261226/poster.webp`} target="_blank" rel="noopener noreferrer"><span className={styles.riotBackdrop} aria-hidden="true" style={{backgroundImage: `url("${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/bollytech-bhilwara-20261226/poster.webp")`}}/><img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/bollytech-bhilwara-20261226/poster.webp`} alt="BollyTech · 26 December · Bhilwara · from ₹999" fetchPriority="high" width={1086} height={1448} /></a> : <Poster e={e} badge={false} priority />}</motion.div>
    );
  const venue = (
    <section className={`ev-sec ${simpleEvent ? styles.simpleSection : desktop ? styles.detailCard : ""}`} id="where">
      <h2>{simpleEvent || desktop ? "Location & arrival" : "Location"}</h2>
      <EventLocation key={locationAccess} e={e} city={city} spotTiming={spotTiming} needsPayment={paid && !myReq?.is_complimentary} publicVenue={e.id === rawId && e.verified === true ? publicVenue : null} />
      {!bolly && <details className={styles.disclosure} onToggle={ev=>setMapOpen(ev.currentTarget.open)}>
        <summary>Area map</summary>
        {!pt.exact && <p className="muted">Map shows the city centre only; use the area search above for the listed locality. Exact meeting spot is not shown.</p>}
        {mapOpen && <AreaMap center={[pt.lat, pt.lon]} zoom={pt.exact ? 14 : 12} radius={pt.exact ? 650 : 2500} height={200} />}
      </details>}
    </section>
  );
  const booking = (
    <aside className={`book ${styles.bookingCard}`} id="book" tabIndex={-1} onFocusCapture={() => setBookingEngaged(true)} onClickCapture={() => setBookingEngaged(true)}>
      {!ended && !bolly && <div className={`book-top ${styles.priceBand}${freeBooking ? " free-booking-band" : ""}${manual ? " "+styles.manualPrice : ""}`}>
        {manual ? <><div className={styles.fee}><div className="amt">{bookingPriceText(e)}</div><small>per person</small></div><div className={styles.availability}><span className={styles.payLaterTag}>₹0 due now</span>{bookingSummary && <small>{bookingSummary}</small>}</div></> : <>
        <div><div className="amt">{bookingPriceText(e)}</div>
          {desktop && <small>{myReq?.paid_at ? "Current event fee" : bookingPriceLabel(e)}</small>}
        </div><div>
          {!desktop && <small>{myReq?.paid_at ? "Current event fee" : bookingPriceLabel(e)}</small>}
          {bookingSummary && <small>{bookingSummary}</small>}
          {desktop && bookingDeadline && <small>{bookingDeadline}</small>}
        </div></>}
      </div>}
      <div className="book-body">
        {paid && !bolly && !closed && !myReq?.paid_at && <p className="plan-note">Minglos collects payment for the independent host. Paid seats are non-refundable if you cancel. If the organiser cancels, we initiate a full refund within 3–5 working days. <Link href="/refunds/">Refund rules</Link> · <Link href="/terms/">Terms</Link> · <Link href="/delivery/">Pass delivery</Link></p>}
        {manual && !bolly && !closed && !myReq?.paid_at && !needsPay && <div className={styles.paymentHint}><span className={styles.paymentIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19l1-4a8 8 0 1 1 4 4l-5 1Z"/><path d="M9 10h6m-6 3h4"/></svg></span><div><strong>{bolly?"Join now, pay later":"Seat request is free"}</strong><p>{bolly?"Register instantly. Your entry QR unlocks after payment review.":e.verified === true ? "After approval, our team shares payment instructions via WhatsApp or email. No transaction number is required from you. Your seat and pass are confirmed only after bank credit is verified." : "Request your seat for free. Once the host and venue are confirmed, we’ll review your request and, if approved, share payment instructions via WhatsApp or email."}</p></div></div>}
        {!manual && !closed && e.verified !== true && !myReq?.paid_at && !["approved", "attended"].includes(myReq?.status ?? "") && <p className="plan-note">No payment to submit a request. We’ll confirm your seat once a host and meeting details are ready.</p>}
        {!bolly && (!desktop || manual) && bookingDeadline && <p className={styles.cutoff}>{bookingDeadline}</p>}

        {full && !closed && !showStatus && nextDate && <p className="plan-note"><Link href={pathFor(nextDate)}>See next available date →</Link></p>}
        <AnimatePresence mode="wait" initial={false}>
          {(bookingError || countsError || accountUnavailable) ? <div key="booking-error" role="alert" className={styles.retry}>Couldn’t check your booking or availability. <button type="button" onClick={retryBooking}>Retry</button></div> : bookingLoading ? <div key="booking-loading" className={styles.bookingLoading} data-signed-in={!!auth.session} role="status" aria-live="polite">Checking your booking and seat availability…</div> : waText ? (
            <WhatsAppDone key="wa" text={waText} heading={`Almost there, ${name}!`} link={whatsappLink(waText)} />
          ) : !showStatus && adminGuestBlocked ? (
            <div key="admin-guest-block" className="status-card s-closed" role="status"><b>Admin accounts cannot join events as guests.</b><p>Manage this event from Admin Desk instead.</p><Link className="btn btn-white btn-sm" href="/admin/">Open Admin Desk →</Link></div>
          ) : !showStatus && hostGuestBlocked ? (
            <div key="host-guest-block" className="status-card s-closed" role="status"><b>You are hosting this event.</b><p>Manage your meetup from Host Desk instead.</p><Link className="btn btn-white btn-sm" href="/host/">Open Host Desk →</Link></div>
          ) : !showStatus && closed ? (
            <motion.div key="closed" className="status-card s-closed" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <div className="st-ic">{state === "ended" ? "🏁" : "🔒"}</div>
              {ended ? <p>{nextDate ? "Try the next date for this meetup." : "Find another meetup on Explore."}</p> : <><b>{closedTitle}</b><p>{closedText}</p></>}
              {nextDate ? <Link className="btn btn-sun btn-sm" href={pathFor(nextDate)}>Next date: {fmtDay(nextDate.date)} →</Link> : <Link className="btn btn-white btn-sm" href="/events/">See what&apos;s on →</Link>}
            </motion.div>
          ) : !showStatus && travelError ? (
            <div key="travel-restriction" className="status-card s-closed" role="status">
              <b>{travelError === PROFILE_CITY_MESSAGE ? "Profile city required" : "Other-city registration closed"}</b>
              <p>{travelError}</p>
              {travelError === PROFILE_CITY_MESSAGE ? <Link className="btn btn-white btn-sm" href="/profile/">Complete your profile</Link> : <Link className="btn btn-white btn-sm" href="/events/">Explore other events</Link>}
            </div>
          ) : showStatus ? (
            <motion.div key="status" className={`status-card s-${myReq!.status} ${styles.bookingStatus}${bolly && needsPay ? " "+styles.bollyHeld : ""}`} initial={{ opacity: 0, scale: 0.92, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: "spring", stiffness: 300, damping: 22 }}>
              <div className={styles.bookingStatusHeading}>
                <motion.span aria-hidden="true" className="st-ic" initial={{ rotate: -20, scale: 0.5 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 10, delay: 0.1 }}>{lapsed ? "⌛" : statusText(myReq!.status)[0]}</motion.span>
                <b>{lapsed ? "Request closed" : myReq!.status === "waitlisted" && pos ? `Waitlist position ${pos}` : ended && needsPay ? "Seat was not confirmed" : needsPay ? "Seat held" : ended && myReq!.status === "approved" ? "Booking history" : ended && myReq!.status === "attended" ? "You attended" : statusText(myReq!.status)[1]}</b>
              </div>
              <p>{lapsed ? `The booking window closed before your request was decided, so it was closed.${myReq!.paid_at ? " Check your refund status below or contact support." : " Nothing was charged."}` : ended && needsPay ? "The payment deadline has passed." : needsPay ? bolly ? "Your spot is reserved while you complete payment." : manual ? "Seat held, not confirmed. Pay only after receiving official instructions. No transaction number is needed from you." : e.verified === true ? "Pay to unlock your door pass." : "Payment opens once the meetup details are confirmed." : ended && (myReq!.status === "approved" || myReq!.status === "attended") ? "View this booking in Your Plans." : myReq!.is_complimentary && myReq!.status === "pending" ? "Your creator request is awaiting approval from the host or Minglos team. Your entry QR unlocks after approval. No payment needed." : statusText(myReq!.status)[2]}</p>
              {(lapsed || myReq!.status === "declined") && nextDate && <Link className="btn btn-sun btn-sm" href={pathFor(nextDate)}>Request the next date: {fmtDay(nextDate.date)} →</Link>}
              {needsPay && !ended && (testEvent ? <div>
                {razorpayTest && !closed && <button type="button" className="btn btn-ink btn-block" disabled={testPaymentBusy} onClick={openTestPayment}>
                  {testPaymentBusy ? "Checking test payment…" : `Pay ${due(myReq!.party_size)} in Razorpay Test Mode`}
                </button>}
                <p className="fine">{razorpayTest ? "Use Razorpay test payment details. No real charge will be made." : "Test checkout is unavailable. Do not transfer money for this QA event."}</p>
                {testPaymentError && <p role="alert">{testPaymentError}</p>}
              </div> : paymentOpen ? <dialog aria-label="Complete payment" ref={el=>{if(el && !el.open)el.showModal()}} onClose={()=>setPaymentOpen(false)} style={{margin:"auto",padding:16,width:"min(94vw,440px)",maxHeight:"85dvh",border:0,borderRadius:20,color:"inherit",background:"white"}}>
                <button type="button" className="btn btn-white btn-sm" onClick={()=>setPaymentOpen(false)}>Close</button>
                <ManualSeatPayment id={myReq!.id} onConfirmed={refreshBooking}/>
              </dialog> : <ManualSeatPayment key={myReq!.id} id={myReq!.id} onConfirmed={refreshBooking} />)}
              {myReq!.is_complimentary && <p className={styles.inviteConfirmed}>Creator guest · Complimentary solo pass · ₹0</p>}
              {myReq!.paid_at && <p className="paid-tag">💳 Paid{myReq!.paid_amount ? " " + rupees(myReq!.paid_amount) : ""}{myReq!.refund_status === "refunded" ? " · refunded ↩" : myReq!.refund_status === "pending" ? " · refund processing ↩" : myReq!.refund_status === "failed" ? " · refund needs attention, contact support" : ""}</p>}
              {!needsPay && (myReq!.status === "approved" || myReq!.status === "attended") && <EventPhotoAlbumLink planRef={e.id} />}
              {ended && <div className="plan-btns" style={{ justifyContent: "center" }}>
                <Link className="btn btn-white btn-sm" href="/saved/">Your Plans →</Link>
                {!needsPay && (myReq!.status === "approved" || myReq!.status === "attended") && <CommunityChatLink planRef={e.id} />}
              </div>}
              {!ended && !needsPay && (myReq!.status === "approved" || myReq!.status === "attended") && <>
                <a className="linkish" href="#where">View meeting details</a>
                <div className="plan-btns" style={{ justifyContent: "center" }}><Link className="btn btn-ink btn-sm" href={`/ticket/?id=${e.id}`}>My door pass 🎫</Link><CalendarButton e={e} /><CommunityChatLink planRef={e.id} /></div>
              </>}
              {myReq?.status==="pending"&&!lapsed&&<WaitlistOffer requestId={myReq.id}/>}
              {!lapsed && state !== "ended" && myReq!.status !== "declined" && myReq!.status !== "attended" && <button className="linkish" type="button" disabled={cancelling} onClick={cancel}>{myReq!.status === "approved" ? "I can't make it" : "Cancel my request"}</button>}
            </motion.div>
          ) : inviteMode ? (
            <motion.section key="creator-invitation" className={styles.creatorInvite} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} aria-label="Creator invitation">
              <span className={styles.inviteOrnament}><RiotEmoji name="sparkles"/></span>
              <span className={styles.inviteEyebrow}>MINGLOS · CREATOR INVITATION</span>
              {!inviteToken || inviteFailed || (inviteInfo && (!inviteInfo.valid || inviteInfo.remaining<1 || inviteFull)) ? <>
                <h2>Invitation unavailable</h2><p>This invitation may be full, closed or invalid.</p><Link href={publicPath} className="btn btn-white btn-block">View regular passes</Link>
              </> : !inviteInfo ? <p role="status">Checking your invitation…</p> : <>
                <h2>Request your creator pass.</h2><p>One night. Good music. Great people.</p>
                <motion.div className={styles.inviteTicket} initial={false} animate={{scale:inviteOpened?1:0.96}}>
                  <span>Complimentary solo pass</span><strong>₹0</strong><small>One guest only · No plus one</small>
                </motion.div>
                {myReq?.is_complimentary ? <p role="status">This free pass has already been used. <Link href="/saved/">View booking history</Link></p> : <>
                  {!inviteOpened && auth.session ? <button className="btn btn-sun btn-block" type="button" onClick={()=>{trackJoin();setInviteOpened(true);}}>Open your invitation</button> : <button className="btn btn-sun btn-block" type="button" disabled={busy || inviteFull || rejoinLimit} onClick={claimInvitation}>{busy?"Submitting…":auth.session?"Request free pass · ₹0":"Log in to request"}</button>}
                  <p className="fine">The host or Minglos team reviews your request. Your personal entry QR unlocks only after approval. No payment or screenshot needed.</p>
                </>}
                {requestError && <p role="alert">{requestError}</p>}
              </>}
            </motion.section>
          ) : (
            <motion.form id="booking-form" data-ui-polish={bolly ? undefined : "booking"} className={styles.bookingForm} key="form" onSubmit={request} initial={false} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {!auth.enabled && <div className="field"><label htmlFor="nm">Your name</label><input id="nm" required autoComplete="given-name" placeholder="First name is fine" value={name} onChange={(x) => setName(x.target.value)} /></div>}
              {bolly && closedAttempt && <div className={styles.rejoinNotice} role="status"><strong>{rejoinLimit?"Rejoin limit reached":`Rejoin available · ${3-attemptCount} left`}</strong><p>{rejoinLimit?"You have already used both rejoin attempts.":"Your previous booking remains closed. A new payment is required if you join again. Check any earlier payment or eligible refund separately in your booking history."}</p><Link href="/saved/">View booking &amp; refund history</Link></div>}
              {bolly && !rejoinLimit && <fieldset className={styles.passes}>
                <legend>Choose your pass <RiotEmoji name="sparkles"/></legend>
                <p>Instant registration · ₹0 upfront</p>
                {BOLLYTECH_PASSES.map(pass => <label key={pass.size}>
                  <input type="radio" name="bollytech-pass" checked={pass.size === passSize} onChange={() => selectPass(pass.size)}/>
                  <span><strong>{pass.name}</strong><small>{pass.note}</small></span>
                  <b>{rupees(pass.paise)}</b>
                </label>)}
              </fieldset>}
              {!bolly && joinMode === "invite" && <p className="fine">Invite only. Sign in with the email on your invitation.</p>}
              {!bolly && (!auth.enabled || auth.session) && <>
                <div className={`field ${styles.icebreaker}`}><label htmlFor="ice">{iceQuestion} <small>(required)</small></label><textarea id="ice" required rows={2} placeholder="Your answer" maxLength={seatIcebreakerLimit(iceQuestion)} value={ice} onChange={(x) => setIce(x.target.value)} /></div>
                <label className="check"><input type="checkbox" disabled={friendUnavailable && !friend} checked={friend} onChange={(x) => { setFriend(x.target.checked); if (!x.target.checked) { setFriendName(""); setFriendMobile(""); } }} /> {soloOnly ? "Come Alone Club · one seat per booking" : friendUnavailable && !friend ? "Only one seat available for this request" : "I’m bringing a friend (+1)"}</label>
                {friend && <fieldset className={styles.companion}>
                  <legend>Friend’s details</legend>
                  <div className="field"><label htmlFor="friend-name">Full name</label><input id="friend-name" required maxLength={120} value={friendName} onChange={(x) => setFriendName(x.target.value)} /></div>
                  <div className="field"><label htmlFor="friend-mobile">Mobile number</label><input id="friend-mobile" type="tel" required maxLength={24} placeholder="+91 or 10 digits" value={friendMobile} onChange={(x) => setFriendMobile(x.target.value)} /></div>
                </fieldset>}
              </>}
              {hostTba(e) && e.verified === true && <p className="fine">{e.publicHostName ? "Host profile will be available soon." : "Host to be announced."}</p>}
              {paid && !full && manual && !bolly && friend && <div className={styles.totalRow}><span>Total for 2 seats</span><strong>{due(2)}</strong></div>}
              {paid && !full && !manual && !bolly && <p><b>{e.priceType === "estimate" ? "Estimated total" : "Total for " + (friend ? "2 seats" : "1 seat")}: {due(friend ? 2 : 1)}</b><br />{payNote} Requesting a seat is free. Pay only after approval.{e.priceType === "reservation" && " Confirmed reservations are non-refundable."}</p>}
              {requestError && <p role="alert">{requestError}{paid && <> <Link href="/saved/">Your plans</Link></>}</p>}
              <motion.button whileTap={{ scale: 0.96 }} className="btn btn-sun btn-block" type="submit" disabled={busy || closed || rejoinLimit}>
                {rejoinLimit ? "Rejoin limit reached" : closed ? "Requests are closed" : busy ? "Sending…" : bolly && !full ? (auth.enabled && !auth.session ? "Log in to join" : closedAttempt ? "Join again" : "Join the event") : auth.enabled && !auth.session ? (full ? "Log in to join the waiting list" : freeBooking ? "Log in to request a free seat" : "Log in · ₹0 now") : full ? "Join the waiting list (free)" : joinMode !== "review" ? "Join the event" : freeBooking ? "Request a free seat" : "Request · ₹0 now"}
              </motion.button>
              {(!auth.enabled || auth.session) && (!paid || full || !auth.enabled) && <p className="fine">{!auth.enabled
                ? "Contact the team to request a seat. Pay only after confirmation."
                : paid ? "Pay only if a seat opens and you’re approved."
                : "Check Your plans for confirmation after the team reviews your request."}</p>}
              {moreDates.length > 0 && <a href="#more-dates-heading" className={`linkish ${styles.otherDates}`}>Choose another date ({moreDates.length})</a>}
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </aside>
  );

  const detailLinks = <nav className={styles.detailLinks} aria-label="Event section links">
    <a href="#event-details">Details</a>
    {previewStrip && <a href="#preview-photos">{bolly?"Party moodboard":"Event preview"}</a>}
    {photoStrip && <a href="#photos">{media ? "Past photos" : "Photos"}</a>}
    {bolly && <a href="#where">Venue</a>}
    {bolly && hostDetails && <a href="#host">Host</a>}
    {!ended && <a href="#before">Before you go</a>}
  </nav>;
  return (
    <div data-page-pending={!!auth.client && ((!counts && !countsError) || (!!memberId && checkedBooking !== eventRef && !bookingError) || (!!hostId && !currentHost)) ? "true" : undefined} data-simple-event-detail={simpleEvent ? "" : undefined} data-special-event-detail={simpleEvent ? undefined : ""} className={`wrap ${styles.eventPage} ${simpleEvent ? styles.simplePage : `${styles.ticketRiot} ${bolly ? styles.bollyRiot : ""} ${desktop ? styles.desktopPage : ""}`}`}>
      <div className={styles.toolbar}>
        <nav className="crumbs" aria-label="Breadcrumb"><Link href="/events/">Explore</Link><span aria-hidden="true">/</span><Link href={`/events/?cat=${e.cat}`}>{cat.label}</Link></nav>
        <div className={styles.actions}>
          <SaveButton id={e.id} label />
          {!closed && full && <SavedSeatWatch eventId={e.id} />}
          <EventShareButton event={e} />
        </div>
      </div>
      {simpleEvent ? (
        <div className={`ev-layout ${styles.simpleHero}`} data-has-poster={!!poster} data-existing-request={showStatus ? "" : undefined}>
          {heading}
          {poster && <div className={styles.simplePoster} data-preview-gallery={previews.length >= 3 ? "" : undefined}>{poster}{previews.length >= 3 && <div className={styles.referenceCollage}><PhotoStrip photos={previews.slice(0,3).map(src => ({src}))} label="Event preview photos" /></div>}</div>}
          <div className={styles.simpleBooking} data-event-booking>{booking}</div>
          <div className={styles.simpleContent} id="event-details">
            <nav className={styles.informationTabs} aria-label="Event information">
              {[["details", "Details"], ["plan", "The plan"], ["faqs", "FAQs"]].map(([key, label]) => <button key={key} type="button" aria-pressed={informationTab === key} aria-controls={`event-${key}-panel`} onClick={() => setInformationTab(key)}>{label}</button>)}
            </nav>
            <div className={styles.informationPanel} id="event-details-panel" data-active={informationTab === "details"}>
            <section className={styles.simpleSection} aria-labelledby="expect-title">
              <h2 id="expect-title"><span className={styles.phoneCopy}>What you’ll do</span><span className={styles.wideCopy}>About the meetup</span></h2>
              <EventIntro key={e.id} text={introText} desktop={desktop} />
              {workshopInclusions}
              {agenda && <><section className={styles.referenceAgenda} id="phone-agenda"><h2>How the plan runs</h2>{agenda}</section><details className={`${styles.disclosure} ${styles.wideCopy}`} id="unfolds"><summary>What to expect</summary>{agenda}</details></>}
            </section>
            {(previewStrip || photoStrip) && <section className={`${styles.simpleSection} ${styles.referencePhotos}`} aria-label="Event photos">
              {previewStrip && <section id="preview-photos"><h2>Event preview photos</h2>{previewStrip}</section>}
              {photoStrip && <section id="photos"><h2>{media?.pastLabel ?? "Event photos"}</h2>{photoStrip}</section>}
            </section>}
            </div>
            <div className={styles.informationPanel} id="event-plan-panel" data-active={informationTab === "plan"}>
            {venue}
            {hostDetails && <section className={styles.simpleSection} id="host" aria-labelledby="meet-host-title">
              <h2 id="meet-host-title">Meet your host</h2>
              {hostDetails}
            </section>}
            {whoComing && <section className={styles.simpleSection} aria-label="Attendees">{whoComing}</section>}
            </div>
            <div className={styles.informationPanel} id="event-faqs-panel" data-active={informationTab === "faqs"}>
            {!ended && <section className={styles.simpleSection} id="before" aria-labelledby="before-title">
              <h2 id="before-title">Before you go</h2>
              <p className={styles.arrivalNote}>{arrivalNote}</p>
              <details className={styles.faq}><summary>Can I come solo?</summary><p>Yes. Request one seat for yourself and come meet the group.</p></details>
              <details className={styles.faq}><summary>How does my seat get confirmed?</summary><p>Check Your Plans after the team reviews your request.{paid ? (manual ? " Our team shares the official payment QR via WhatsApp or email after approval. Pay once; the team verifies the credit and confirms your seat." : " Complete payment when prompted to confirm your spot.") : " There is no booking fee."}</p></details>
              <details className={styles.faq}><summary>Where’s my QR pass?</summary><p>After confirmation, open your pass in Your Plans and show the QR at check-in.</p></details>
              <details className={styles.faq}><summary>What if I can’t make it?</summary><p>Cancel through Your Plans. If Minglos cancels, you get a full refund. <Link href="/safety/">Help &amp; safety</Link></p></details>
            </section>}
            {ended && <section className={styles.simpleSection}><h2>Past event</h2><p>This meetup has ended. Open Your plans for your booking history, or explore another date.</p><Link href="/saved/">Your plans →</Link></section>}
            </div>
          </div>
        </div>
      ) : desktop ? (
        <div className={styles.desktop}>
          <DesktopEventHero key={e.id} hasPoster={!!poster}>
            {poster && <div className={styles.desktopPoster}>{poster}</div>}
            <div className={styles.desktopBooking} data-event-booking>
              {heading}
              {booking}
              {!bolly && detailLinks}
            </div>
          </DesktopEventHero>
          {bolly && detailLinks}
          <div className={styles.detailGrid} id="event-details">
            <section className={styles.detailCard} aria-labelledby="expect-title">
              <h2 id="expect-title">What to expect {bolly && <RiotEmoji name="music"/>}</h2>
              <EventIntro key={e.id} text={introText} desktop />
              {workshopInclusions}
              {agenda}
              {whoComing}
            </section>
            {venue}
          </div>
          {previewStrip && <section className={styles.desktopPhotos} id="preview-photos"><h2>{bolly?"Party moodboard":"Event preview photos"} {bolly && <RiotEmoji name="cheers"/>}</h2>{previewStrip}</section>}
          {photoStrip && <section className={styles.desktopPhotos} id="photos" aria-labelledby="event-photos-title">
            <h2 id="event-photos-title">{media ? "A look at our last Bhilwara meetup" : "Event photos"}</h2>
            {media && <p>{media.pastLabel}</p>}
            {photoStrip}
          </section>}
          {(hostDetails || !ended) && <div className={`${styles.detailGrid} ${styles.finalDetailGrid}`}>
            {hostDetails && <section className={styles.detailCard} id="host" aria-labelledby="meet-host-title">
              <h2 id="meet-host-title">Meet your host</h2>
              {hostDetails}
            </section>}
            {!ended && <section className={styles.detailCard} id="before" aria-labelledby="before-title">
              <h2 id="before-title">Before you go</h2>
              <details className={styles.faq}><summary>Can I come solo?</summary><p>Yes. Request one seat for yourself and come meet the group.</p></details>
              <details className={styles.faq}><summary>How does my seat get confirmed?</summary>{bolly?<p>Register, open Pay Here, and submit your payment screenshot. Your entry QR appears in Your Plans after verification.</p>:<p>Check Your Plans after the team reviews your request.{paid && (manual ? " Our team shares the official payment QR via WhatsApp or email after approval. Pay once; the team verifies the credit and confirms your seat." : " Complete payment when prompted to confirm your spot.")}</p>}</details>
              <details className={styles.faq}><summary>Where’s my QR pass?</summary><p>After confirmation, open your pass in Your Plans and show the QR at check-in. {arrivalNote}</p></details>
              <details className={styles.faq}><summary>What if I can’t make it?</summary><p>{bolly?"Cancel through Your Plans. We aim to return eligible verified payments within 24 hours of cancellation. You can rejoin twice with a new payment while booking is open.":"Cancel through Your Plans. If Minglos cancels, you get a full refund."} <Link href="/safety/">Help &amp; safety</Link></p></details>
            </section>}
          </div>}
        </div>
      ) : (
        <>
          {heading}
          {bolly && poster}
          <div className={`ev-layout ${styles.layout}`}>
            <div id={bolly ? "event-details" : undefined}>
              {bolly && detailLinks}
              {!bolly && poster}
              <EventIntro key={e.id} text={introText} />
              {workshopInclusions}
              {previewStrip && <details className={styles.disclosure} id="preview-photos" open={bolly || undefined}><summary>{bolly?"Party moodboard":"Event preview photos"} {bolly && <RiotEmoji name="cheers"/>}</summary>{previewStrip}</details>}
              {photoStrip && <details className={styles.disclosure} id="photos">
                <summary>{media?.pastLabel ?? "Event photos"}</summary>
                {photoStrip}
              </details>}
              {agenda && <details className={styles.disclosure} id="unfolds"><summary>What to expect</summary>{agenda}</details>}
              {whoComing}
              {hostDetails && (announcedHost ? <section className={styles.mobileHostPreview} id="host" aria-label="Meet your host"><h2>Meet your host</h2>{hostDetails}</section> : <details className={styles.disclosure} id="host" open={bolly || undefined}><summary>Host profile and reviews</summary>{hostDetails}</details>)}
              {venue}
              {!ended && <details className={styles.disclosure} id="before">
                <summary>Before you go</summary>
                <p>{arrivalNote} If you can’t make it, cancel through Your Plans. If Minglos cancels, you get a full refund.</p>
                <Link href="/safety/">Help &amp; safety</Link>
              </details>}
            </div>
            {booking}
          </div>
        </>
      )}

      {moreDates.length > 0 && <section className="sec" style={{ paddingBottom: 0 }} aria-labelledby="more-dates-heading">
        <div className="group-head"><h3 id="more-dates-heading">Choose another date</h3></div>
        <ul className={styles.dates}>
          {moreDates.slice(0, 4).map(x => <li key={x.id}><Link className="btn btn-white btn-sm" href={pathFor(x)}>{fmtDay(x.date)} · {x.time}</Link></li>)}
        </ul>
        {moreDates.length > 4 && <details key={e.id}>
          <summary className="btn btn-white">Show {moreDates.length - 4} more {moreDates.length === 5 ? "date" : "dates"}</summary>
          <ul>{moreDates.slice(4).map((x) => <li key={x.id}><Link href={pathFor(x)}>{fmtDay(x.date)} · {x.time}</Link></li>)}</ul>
        </details>}
      </section>}
      {others.length > 0 && (simpleEvent ? <details className={styles.simpleRelated} open={phoneEvent}>
        <summary>More plans to try</summary>
        <div className="group-head"><Link className="btn btn-white btn-sm" href="/events/">Explore all →</Link></div>
        <div className="grid">{others.map((x, i) => <EventCard key={x.id} e={x} index={i} />)}</div>
      </details> : <section className="sec"><div className="group-head"><h3>More plans to try</h3><Link className="btn btn-white btn-sm" href="/events/">Explore all →</Link></div><div className="grid">{others.map((x, i) => <EventCard key={x.id} e={x} index={i} />)}</div></section>)}

      {!ended && <div className={`mobile-book${freeBooking ? " free-mobile-book" : ""} ${bookOnScreen ? "away" : ""}`} aria-hidden={bookOnScreen}><div><b>{myReq?.is_complimentary || (inviteMode && inviteInfo?.valid && inviteInfo.remaining>0 && !showStatus) ? "₹0" : bookingPriceText(e)}</b> <small className="muted">{myReq?.is_complimentary || (inviteMode && inviteInfo?.valid && inviteInfo.remaining>0 && !showStatus) ? "Creator solo pass" : bolly?"onwards · Register free":bookingPriceLabel(e)}</small></div><a style={!showStatus && !closed && !full && paid ? {whiteSpace:"nowrap",fontSize:"clamp(13px,3.6vw,16px)",paddingInline:12,flexShrink:0}:undefined} tabIndex={bookOnScreen ? -1 : undefined} className={`btn btn-sm ${showStatus ? "btn-white" : "btn-sun"}`} href="#book" onClick={() => {if(!showStatus && !closed)trackJoin();setBookingEngaged(true);}}>{bookingCta}</a></div>}

    </div>
  );
}

function EventLocation({ e, city, spotTiming, needsPayment, publicVenue }: { e: MeetEvent; city: string; spotTiming: string; needsPayment: boolean; publicVenue?: PublicVenue | null }) {
  const auth = useAuth();
  const ref = e.key.startsWith("x") ? e.id : null;
  const meet = useMeetingInfo(auth.client, ref);
  const loc = useEventLocation(auth.client, ref, !!ref && !!auth.session);
  const bollyVenue = e.id === BOLLYTECH_REF;
  const areaMaps = bollyVenue ? BOLLYTECH_MAP : publicAreaMapsUrl(e.area, e.city, city);
  const exactPin = loc?.allowed && !spotTiming ? loc.maps_url : null;
  const canShowVenue = !!loc?.allowed && !spotTiming;
  return <>
    <div className={`${styles.location} mg-venue`}>
      {bollyVenue && <p><b>Spectrum Restro &amp; Bar</b><br/>Hotel Gauravi Inn rooftop, Ajmer Road</p>}
      {!bollyVenue && publicVenue && <p><b>{publicVenue.venue_name}</b> · {publicVenue.street_address}, {publicVenue.locality}, {publicVenue.region} {publicVenue.postal_code}</p>}
      {canShowVenue ? (
        loc?.address ? <p>{loc.address}</p> : !exactPin && <p className="muted">Ask your host for the exact meeting spot.</p>
      ) : bollyVenue ? null : e.verified !== true ? <p className="muted">Venue and arrival details will be shared once the meeting arrangements are confirmed.</p> : <p className="muted">The public location label is shown above. Exact meeting point and arrival instructions are shared in Your plans after confirmation{needsPayment ? " and payment" : ""}.{spotTiming}</p>}
      {meet?.landmark && <p><b>Landmark</b> · {meet.landmark}</p>}
      {canShowVenue && (loc?.address || loc?.maps_url) && <p><b>Your meeting point is ready.</b></p>}
      {canShowVenue && (loc?.meeting_point || meet?.meeting_point) && <p><b>Meeting point</b> · {loc?.meeting_point || meet?.meeting_point}</p>}
    </div>
    {bollyVenue && <div className={styles.bollyVenueMap}>
      {/* The map is a tap-through preview. It cannot capture vertical page scrolling. */}
      <div className={styles.bollyMapVisual} inert aria-hidden="true">
        <AreaMap center={BOLLYTECH_PIN} zoom={17} pins={[{id:"bollytech-venue",lat:BOLLYTECH_PIN[0],lon:BOLLYTECH_PIN[1],label:"Spectrum Restro & Bar"}]} height={200} />
      </div>
      <a className={styles.bollyMapTap} href={BOLLYTECH_MAP} target="_blank" rel="noopener noreferrer" aria-label="Open Spectrum Restro & Bar pin in Google Maps">
        <span className={styles.bollyMapLabel}>Spectrum Restro &amp; Bar</span><span className={styles.bollyMapOpen}>Google Maps ↗</span>
      </a>
    </div>}
    <a className="linkish" href={bollyVenue ? areaMaps : exactPin || areaMaps} target="_blank" rel="noopener noreferrer">{bollyVenue || exactPin ? "Open venue pin in Google Maps" : "View the public location in Google Maps ↗"}</a>
  </>;
}

/* Host of a real event (from the admin desk): photo, bio, rating out of 5 and what guests said. */
const TAG_LABEL: Record<string, string> = { welcome: "made people feel welcome", flowing: "kept it flowing", safe: "felt safe", fun: "so much fun", organised: "well organised" };

function RealHost({ id, planRef, profile: h, loading }: { id: number; planRef: string; profile: EventHostProfile | null; loading: boolean }) {
  const auth = useAuth();
  const [r, setR] = useState<{ avg_rating: number; reviews: number } | null>(null);
  const [rev, setRev] = useState<{ rating: number; comment: string; first_name: string }[]>([]);
  const [tags, setTags] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!auth.client) return;
    let active = true;
    auth.client.rpc("host_ratings", { p_ids: [id] }).then(({ data }) => { if (active) setR((data as (typeof r)[])?.[0] ?? null); });
    auth.client.rpc("host_tag_counts", { p_host_id: id }).then(({ data }) => { if (active) setTags((data as Record<string, number>) ?? {}); });
    auth.client.rpc("plan_reviews", { p_plan_ref: planRef }).then(({ data }) => { if (active) setRev(((data as typeof rev) ?? []).filter((x) => x.comment && Number(x.rating)>=1 && Number(x.rating)<=5).slice(0, 4)); });
    return () => { active = false; };
  }, [auth.client, id, planRef]);
  if (loading) return <div className="skeleton" style={{ minHeight: 90 }} />;
  if (!h) return <div className="host-row"><p>Host details will be added soon.</p></div>;
  return (
    <Reveal className="host-row host-row-link" style={{ marginBottom: 14 }}>
      <Link href={`/host-profile/?id=${id}`} className="host-row-hit" aria-label={`Open ${h.name}'s host profile`} />
      <div className="av" style={{ background: "#5E6B3B" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {h.photo_url ? <img src={h.photo_url} alt={h.name} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /> : h.name[0]}
      </div>
      <div><span className="eyebrow">{CONFIG.brand} host · verified</span><h3><span className="host-name-u">{h.name}</span> <span className="verified" aria-label="Verified host">✓</span> <span className="host-go" aria-hidden="true">→</span></h3>
        {r && r.reviews > 0 ? <p className="host-rating"><b>★ {Number(r.avg_rating).toFixed(1)}</b> / 5 · {r.reviews} review{r.reviews === 1 ? "" : "s"}</p> : <p className="host-rating muted">New host · no reviews yet</p>}
        {Object.keys(tags).length > 0 && <div className="host-tags">{Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => <span key={k}>{TAG_LABEL[k] ?? k} · {n}</span>)}</div>}
        {h.bio && <p className="muted">{h.bio}</p>}
        {rev.length > 0 && <ul className="host-reviews">{rev.map((x, i) => <li key={i}><b>{"★".repeat(x.rating)}</b> “{x.comment}” <small>– {x.first_name}</small></li>)}</ul>}
      </div>
    </Reveal>
  );
}

function EventIntro({ text, desktop = false }: { text: string; desktop?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const clean = text?.trim();
  if (!clean) return null;
  const oneLine = clean.replace(/\s+/g, " ");
  const limit = desktop ? 185 : 95;
  const long = oneLine.length > limit;
  const opening = oneLine.slice(0, limit - 3);
  const preview = opening.replace(/\s+\S*$/, "").trimEnd() || opening;
  return (
    <div className={styles.intro}>
      <p id="event-intro">{long && !expanded ? preview + "…" : clean}</p>
      {long && <button type="button" aria-expanded={expanded} aria-controls="event-intro" onClick={() => setExpanded(value => !value)}>
        {expanded ? "Show less" : "Read more"}
      </button>}
    </div>
  );
}




