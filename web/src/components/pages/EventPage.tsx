"use client";
import { CommunityChatLink } from "../chat/CommunityChatLink";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import styles from "./EventPage.module.css";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { EventCard, HostAv, PageContentSkeleton, Poster, Reveal, SaveButton, WhatsAppDone } from "../ui";
import { burstFrom } from "../fx";
import { CONFIG } from "@/lib/config";
import { useSeoHead } from "@/lib/useSeoHead";
import { type MeetEvent, addressDropAt, bookingClosesAt, bookingState, catOf, cityName, endsAt, eventUrl, eventPhase, eventSeriesKey, fmtDay, startsAt, typePhotos, hostTba, fmtWhen, hostNames, priceLabel, priceShort, relatedBookableEvents, whatsappLink } from "@/lib/events";
import { CalendarButton, useLiveRefresh, useSeatStream } from "../plans";
import { checkoutClosedMessage, payForSeat, rupees } from "@/lib/razorpay";
import { formatSeatIcebreaker, seatIcebreaker, seatIcebreakerLimit } from "@/lib/seatIcebreakers";
import { eventAlbumPhotos } from "@/lib/eventAlbums";
import { PhotoStrip } from "../Photos";
import { AreaMap } from "../AreaMap";
import { areaPoint } from "@/lib/geo";
import { ExactLocation, WhoComing } from "../EventBits";
import { usePastPhoto } from "../Diary";
import { useEventLocation, useMeetingInfo, useTypeUploads } from "@/lib/eventMedia";

type MyReq = { id: number; status: "pending" | "approved" | "waitlisted" | "declined" | "cancelled" | "attended"; party_size: number; paid_at?: string | null; paid_amount?: number | null; refund_status?: string | null; auto_closed_at?: string | null } | null;

const STATUS = {
  pending: ["⏳", "Request sent", "The team is reviewing requests. Seats go to the most complete profiles first."],
  approved: ["🎉", "You're in!", "Your door pass is ready. Show its QR code at the door."],
  waitlisted: ["🕒", "You're on the waiting list", "If a seat opens up, the highest-priority person on the list gets it. Complete your profile to move up."],
  declined: ["🙏", "Not this time", "This plan is full. Try another date. There's something on every day."],
  attended: ["✅", "You're checked in!", "Have the best time. We’ll remind you to rate your host after the event."],
} as const;
// any status we don't know yet shows a neutral card instead of crashing the page
const statusText = (s: string) => (STATUS as Record<string, readonly [string, string, string]>)[s] ?? ["📌", "Your request", "Check Your plans for the latest status."];

const MOBILE_STATUS: Record<string, string> = { pending: "⏳ Requested", approved: "✅ You're in", waitlisted: "🕒 On waiting list", declined: "Not this time", attended: "✅ Checked in" };

// real events (added by hosts or the team) have keys like x123; title matching is for them only, never for sample plans
const isReal = (x: { key: string }) => /^x\d+$/.test(x.key);
const normTitle = (t: string) => t.split(" · ")[0].trim().toLowerCase();
const sameTitle = (a: string, b: string) => normTitle(a) === normTitle(b);

export default function EventPage() {
  const id = useSearchParams().get("id");
  const auth = useAuth();
  return <EventDetails key={JSON.stringify([id, auth.me?.id])} />;
}

function EventDetails() {
  const params = useSearchParams();
  const { ready, customLoaded, catalogError, byId, upcoming, today, addRequest, toast, confirm } = useApp();
  const auth = useAuth();
  const rawId = params.get("id") ?? "";

  // Old link to a past date? Show the next date of the same plan.
  const e = useMemo(() => {
    const found = byId(rawId);
    if (found) return found;
    const key = rawId.replace(/-\d{8}$/, "");
    return upcoming.find((x) => `${x.key}-${x.city}` === key);
  }, [rawId, byId, upcoming]);
  useEffect(() => {
    if (!e || !customLoaded || window.location.hash !== "#more-dates-heading") return;
    document.getElementById("more-dates-heading")?.scrollIntoView({ block: "start" });
  }, [e, customLoaded]);
  // the next date of the same plan: same sample key, or same title in the same city for real events (each date is its own event: its own requests and statuses)
  const nextDate = useMemo(() => (e ? upcoming.filter((x) => x.city === e.city && x.id !== e.id && x.date > e.date && (x.key === e.key || (isReal(x) && isReal(e) && sameTitle(x.title, e.title))) && bookingState(x) === "open").sort((a, b) => a.date.getTime() - b.date.getTime())[0] : undefined), [e, upcoming]);

  const uploads = useTypeUploads();
  const { photoFor } = usePastPhoto(e && e.day < 0 ? e.city : undefined);
  const [counts, setCounts] = useState<{ approved_seats: number; waitlisted: number; interested: number } | null>(null);
  // tab title ("Introverts' Dinner · Jaipur · minglos"), description and Google's event data (area and city only)
  useSeoHead(e ? eventSeo(e, counts ? Math.max(0, e.seats - counts.approved_seats) : e.left) : null);
  const [myReq, setMyReq] = useState<MyReq>(null);
  const [pos, setPos] = useState<number | null>(null);
  const [name, setName] = useState(""); const [ice, setIce] = useState(""); const [friend, setFriend] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [busy, setBusy] = useState(false);
  const bookingLock = useRef(false);
  const cancelLock = useRef(false);
  const [cancelling, setCancelling] = useState(false);
  const [waText, setWaText] = useState<string | null>(null);
  // hide the sticky phone bar while the booking card itself is on screen (it used to cover the form)
  const [bookOnScreen, setBookOnScreen] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (!e) return;
    const next = [startsAt(e).getTime(), endsAt(e).getTime(), bookingClosesAt(e).getTime(),
      ...upcoming.filter(x => x.city === e.city).map(x => bookingClosesAt(x).getTime())]
      .filter((at) => at > clock).sort((a, b) => a - b)[0];
    const refreshClock = () => { if (!document.hidden) setClock(Date.now()); };
    const timer = next === undefined ? undefined : window.setTimeout(() => setClock(Date.now()), Math.max(50, next - Date.now() + 80));
    document.addEventListener("visibilitychange", refreshClock);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", refreshClock); };
  }, [e, clock, upcoming]);
  useEffect(() => {
    const el = document.getElementById("book"); if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([x]) => setBookOnScreen(x.isIntersecting), { rootMargin: "0px 0px -80px 0px" });
    io.observe(el); return () => io.disconnect();
  }, [e?.id, ready]);

  // Real numbers + my request, when login is on.
  useEffect(() => {
    if (!e || !auth.client) return;
    auth.client.rpc("plan_counts", { p_refs: [e.id] }).then(({ data }) => setCounts(data?.[0] ?? null));
  }, [e, auth.client]);
  const [bookingError, setBookingError] = useState(false);
  const generation = useRef(0);
  const loadMine = useCallback(() => {
    if (!e || !auth.client || !auth.me) { setMyReq(null); return; }
    const seq = ++generation.current;
    auth.client.from("plan_requests").select("id,status,party_size,paid_at,paid_amount,refund_status,auto_closed_at").eq("plan_ref", e.id).eq("user_id", auth.me.id).maybeSingle()
      .then(({ data, error }) => { if (seq !== generation.current) return; setBookingError(!!error); if (!error) setMyReq(data as MyReq); }, () => { if (seq === generation.current) setBookingError(true); });
  }, [e, auth.client, auth.me]);
  useEffect(() => {
    loadMine();
    if (auth.me?.display_name && auth.me.display_name !== "New member") setName((n) => n || auth.me!.display_name);
  }, [loadMine, auth.me]);
  useLiveRefresh(loadMine, 60000);
  useSeatStream(loadMine);
  useEffect(() => {
    let active = true;
    setPos(null);
    if (myReq?.status === "waitlisted" && auth.client && e) auth.client.rpc("my_waitlist_position", { p_plan_ref: e.id }).then(({ data }) => { if (active) setPos(data ?? null); });
    return () => { active = false; };
  }, [myReq, auth.client, e]);

  // real events (x…) come from the database: wait for them before saying "not found"
  if (!e && catalogError) return <section className="wrap page-hero" role="alert"><h1>Meetup details couldn’t load</h1><button type="button" className="btn btn-sun" onClick={() => location.reload()}>Retry</button></section>;
  if (!ready || (!e && !!rawId && !customLoaded)) return <div className="wrap" style={{ padding: "32px 0 60px" }}><PageContentSkeleton /></div>;
  if (!e) return (
    <section className="wrap page-hero">
      <h1>This plan has <span className="serif">wandered off.</span></h1><p>It may have finished or been renamed.</p>
      <div style={{ marginTop: 24 }}><Link className="btn btn-sun" href="/events/">See what&apos;s on →</Link></div>
    </section>
  );

  const pastPhoto = e.day < 0 ? photoFor(e) : null;
  const city = cityName(e.city);
  const pt = areaPoint(e.area, e.city);
  const cat = catOf(e.cat);
  const hosts = e.hosts.map((h) => ({ name: h, color: "#D8C59D", bio: `Verified ${CONFIG.brand} host.` }));
  const recap = eventAlbumPhotos(e.id);
  const gallery = recap.length ? recap : e.eventType ? [...(uploads[e.eventType] ?? []), ...typePhotos(e.eventType)] : [];
  const left = counts ? Math.max(0, e.seats - counts.approved_seats) : e.left;
  const full = left === 0;
  // real events close for requests at their booking deadline; sample plans once their day has passed
  const state = bookingState(e, clock);
  const phase = eventPhase(e, clock);
  const closed = state !== "open";
  const closedTitle = phase === "live" ? "This event is live" : phase === "ended" ? "This event has ended" : "Registration closed";
  const closedText = phase === "live" ? "The event is underway, so we can’t accept bookings now." : phase === "ended" ? "This event is over, so it no longer takes requests." : "This event is no longer accepting requests.";
  const pct = Math.round((1 - left / e.seats) * 100);
  const series = eventSeriesKey(e);
  const moreDates = upcoming.filter((x) => x.id !== e.id && bookingState(x, clock) === "open" && eventSeriesKey(x) === series)
    .sort((a, b) => +startsAt(a) - +startsAt(b));
  const others = relatedBookableEvents(e, upcoming, clock);
  const paid = e.priceType !== "free" && e.price > 0;
  const needsPay = !!myReq && myReq.status === "approved" && !myReq.paid_at && paid;
  async function payToConfirm(ev: React.MouseEvent<HTMLButtonElement>) {
    if (!auth.client || !myReq || !e || bookingLock.current || cancelLock.current) return;
    if (closed) return toast("Payment closes one hour before the event.");
    const btn = ev.currentTarget; bookingLock.current = true; setBusy(true); setRequestError("");
    try {
      const { seat, dismissedAmount } = await payForSeat(auth.client, { plan_ref: e.id, request_id: myReq.id, price_hint: e.price });
      setBusy(false);
      if (!seat) return setRequestError(checkoutClosedMessage(dismissedAmount));
      burstFrom(btn, ["🎉", "🎫", "✨"]); setMyReq({ ...myReq, status: seat.status as NonNullable<MyReq>["status"], paid_at: seat.paid_at ?? new Date().toISOString() });
      toast(["approved","attended"].includes(seat.status) ? "Paid ✓ Your door pass is ready" : "Payment received. Check Your plans for your seat status.");
    } catch (err) { setRequestError((err as Error).message); }
    finally { bookingLock.current = false; setBusy(false); }
  }
  const payNote = e.priceType === "reservation" ? "Food and drinks are ordered separately." : e.priceType === "per person" ? "Covers everything listed in the plan." : e.priceType === "estimate" ? "Final inclusions and price shared before you pay." : "₹0 booking fee only. Activity, venue, food and drink costs are not included unless explicitly listed. The estimated total is not specified; check the details before requesting a seat.";
  const score = auth.me?.profile_score;
  const due = (size: number) => rupees(e.price * size * 100);
  const audience = e.audience === "women" ? "Women only · 18+" : e.audience === "men" ? "Men only · 18+" : "Everyone · 18+";
  const endDay = endsAt(e).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
  const overnight = startsAt(e).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) !== endsAt(e).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  const endLabel = e.end ? ` – ${overnight ? endDay + " " : ""}${e.end}` : "";
  const spotTiming = Date.now() < addressDropAt(e).getTime() ? ` Exact details are scheduled for ${fmtWhen(addressDropAt(e))}.` : "";

  const iceQuestion = e ? seatIcebreaker(e) : "";

  async function request(ev: React.FormEvent) {
    ev.preventDefault();
    if (!e || bookingLock.current || cancelLock.current) return;
    bookingLock.current = true;
    try {
    setRequestError("");
    if (left === 1 && friend) return toast("Only one seat remains. Uncheck the friend option to continue.");
    if (closed) return toast("Requests for this plan are closed.");
    const submitBtn = (ev.currentTarget as HTMLFormElement).querySelector("button[type=submit]");
    if (auth.enabled) {
      if (!auth.requireLogin(`/event/?id=${e.id}`)) return;
      if (!auth.client || !auth.me) return toast("Still loading your account. Try again in a second.");
      if (friend && !full) {
        setBusy(true);
        const { data, error } = await auth.client.rpc("plan_counts", { p_refs: [e.id] });
        setBusy(false);
        if (error || !data?.[0]) return setRequestError("Couldn’t verify availability. Please retry.");
        setCounts(data[0]);
        if (e.seats - data[0].approved_seats < 2) return setRequestError("Two seats are no longer available. Change to one seat if available, or choose another date.");
      }
      const icebreaker = formatSeatIcebreaker(iceQuestion, ice);
      // paid plans: pay first (Razorpay); the verified payment creates the seat request. Waiting list stays free.
      if (paid && !full) {
        setBusy(true);
        try {
          const { seat, dismissedAmount } = await payForSeat(auth.client, { plan_ref: e.id, party_size: friend ? 2 : 1, icebreaker, price_hint: e.price });
          setBusy(false);
          if (!seat) return setRequestError(checkoutClosedMessage(dismissedAmount));
          generation.current++;
          burstFrom(submitBtn, ["🎉", "🥳", "✨", "💖", "💸"]);
          setMyReq({ id: seat.id, status: seat.status as NonNullable<MyReq>["status"], party_size: seat.party_size, paid_at: seat.paid_at ?? new Date().toISOString() });
          toast("Paid ✓ Request sent. Refunded automatically if you don't get a seat");
        } catch (err) { setBusy(false); setRequestError((err as Error).message); }
        return;
      }
      setBusy(true);
      const row = { plan_ref: e.id, party_size: friend ? 2 : 1, icebreaker, status: full ? "waitlisted" : "pending" };
      // asked before (and cancelled)? re-send that request instead of creating a duplicate
      if (myReq && myReq.status !== "cancelled") { loadMine(); return toast("You already requested this plan. Status refreshed."); }
      const res = myReq
        ? await auth.client.from("plan_requests").update({ status: row.status, party_size: row.party_size, icebreaker: row.icebreaker }).eq("id", myReq.id).eq("status", "cancelled").select("id,status,party_size").maybeSingle()
        : await auth.client.from("plan_requests").insert(row).select("id,status,party_size").single();
      if (res.error?.code === "23505" || (!res.error && !res.data)) {
        loadMine();
        return toast("Your request already exists or changed in another tab. Status refreshed.");
      }
      setBusy(false);
      if (res.error) return setRequestError("Couldn't send your request: " + res.error.message);
      generation.current++;
      burstFrom(submitBtn, full ? ["⏳", "✨", "🙌"] : ["🎉", "🥳", "✨", "💖", "🍕"]);
      setMyReq(res.data as MyReq);
      toast(full ? "Added to the waiting list ✓" : "Request sent ✓");
      return;
    }
    const what = full ? `a place on the waiting list${friend ? " (2 people)" : ""}` : friend ? "2 seats" : "a seat";
    const msg = `Hi! I'd like ${what} at *${e.title}* on ${fmtDay(e.date)}, ${e.time} (${e.area}, ${city}).\n\nName: ${name}${ice ? `\nAsk me about: ${ice}` : ""}\n\nRef: ${e.id}`;
    addRequest({ id: e.id, name, friend, at: Date.now() });
    setWaText(msg);
    toast("Saved to Your plans ✓");
    } catch { setRequestError("Couldn’t send your request. Check your connection and retry."); }
    finally { bookingLock.current = false; setBusy(false); }
  }

  async function cancel() {
    if (!myReq || !auth.client || !e || cancelLock.current || bookingLock.current) return;
    cancelLock.current = true;
    setCancelling(true);
    try {
    const ok = await confirm({ title: myReq.status === "approved" ? "Give up your seat?" : "Cancel your request?", danger: true, ok: "Yes, cancel", cancel: "Keep my spot",
      body: `${e.title} · ${fmtDay(e.date)}${myReq.status === "approved" ? ". Your seat goes to the next person on the waiting list." : ""}${myReq.paid_at ? (myReq.status === "approved" && e.priceType === "reservation" ? " Your confirmed reservation is non-refundable." : myReq.status === "pending" || myReq.status === "waitlisted" ? " Cancelling before confirmation starts an automatic refund. Check Your plans for updates." : " Cancelling a confirmed booking does not start an automatic refund.") : ""}` });
    if (!ok) return;
    const { data, error } = await auth.client.from("plan_requests").update({ status: "cancelled" }).eq("id", myReq.id).eq("status", myReq.status).select("id");
    if (error) return toast("Couldn't cancel: " + error.message);
    if (!data?.length) { loadMine(); return toast("Your booking changed. Status refreshed; cancellation was not confirmed."); }
    generation.current++;
    setMyReq({ ...myReq, status: "cancelled" }); toast("Booking cancelled. Isliye toh abhi tak single ho 😏");
    } catch { toast("Couldn’t cancel. Check your connection and retry."); }
    finally { cancelLock.current = false; setCancelling(false); }
  }

  const share = async () => {
    const data = { title: e.title, text: `${e.title} · ${fmtDay(e.date)}, ${e.time}`, url: location.href };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (err) { if ((err as Error)?.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(data.url); toast("Link copied"); } catch { toast("Copy the link from your address bar"); }
  };

  const showStatus = myReq && myReq.status !== "cancelled";
  const lapsed = !!myReq && (!!myReq.auto_closed_at || (state === "ended" && (myReq.status === "pending" || myReq.status === "waitlisted")));

  const bookingCta = showStatus
    ? lapsed ? "Request closed" : needsPay ? "Pay to confirm" : MOBILE_STATUS[myReq.status] ?? "View request"
    : closed ? closedTitle : full ? "Join waiting list" : auth.enabled && !auth.session ? "Sign in to request" : paid ? "See price & request" : "Request a seat";

  return (
    <div className="wrap">
      <div className={styles.toolbar}>
        <nav className="crumbs" aria-label="Breadcrumb"><Link href="/events/">Explore</Link> / <Link href={`/events/?cat=${e.cat}`}>{cat.label}</Link></nav>
        <div className={styles.actions}>
          <SaveButton id={e.id} label />
          <button className="btn btn-white btn-sm" onClick={share} aria-label="Share">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3m-5 5 5-5 5 5M5 12v8h14v-8"/></svg>Share
          </button>
        </div>
      </div>
      <div className={`ev-head ${styles.heading}`}>
        <div>
          <motion.h1 initial={false} animate={{ opacity: 1, y: 0 }}>{e.title}</motion.h1>
          {phase !== "upcoming" && <span className={`event-phase-pill ${phase}`} role="status">{phase === "live" ? <><i aria-hidden="true" />Live · booking closed</> : "Ended"}</span>}
          <div className={styles.facts}>
            <div><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>
              <span>{fmtDay(e.date)} · {e.time}{endLabel}</span></div>
            <div><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
              <span>{[e.area, city].filter(Boolean).join(", ")}</span></div>
          </div>
          <div className="meta" style={{ marginTop: 8 }}>
            {hostTba(e) ? <span className="host-tba">🎙️ Host not confirmed yet</span> : <>
            <span className="faces" style={{ display: "inline-flex" }}>{hosts.map((h: any) => <span key={h.name} style={{ background: h.color, width: 28, height: 28, fontSize: 12 }}>{h.name[0]}</span>)}</span>
            hosted by {e.hostId ? <Link href={`/host-profile/?id=${e.hostId}`} style={{ fontWeight: 800, textDecoration: "underline" }}>{hostNames(e)}</Link> : <b>{hostNames(e)}</b>}{e.hostId && <span className="verified" aria-label="Host profile available">✓</span>}</>}
            {e.tags.map(t => <span key={t} className="tag">{t}</span>)}
          </div>
        </div>
      </div>

      <div className={`ev-layout ${styles.layout}`}>
        <div>
          {(e.day >= 0 || pastPhoto) && <motion.div className="ev-hero" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }}><Poster e={pastPhoto ? { ...e, image: pastPhoto } : e} title /></motion.div>}
          <EventIntro key={e.id} text={e.blurb} />
          <SectionNav price={priceShort(e)} cta={bookingCta}
            items={[...(gallery.length > 1 ? [["photos", "Photos"]] : []), ["unfolds", "How it unfolds"], ["going", "Who's coming"], ["host", "Host"], ["where", "Location"], ["before", "Before you go"]] as [string, string][]} />

          {gallery.length > 1 && (
            <section className="ev-sec" id="photos">
              <h2>{recap.length ? "Event photos" : <>From past <span className="serif" style={{ color: "var(--pink)" }}>meetups</span></>}</h2>
              <p className="muted" style={{ marginBottom: 6 }}>Real photos from this plan. Tap to open.</p>
              <PhotoStrip photos={gallery.map((src) => ({ src }))} label={`Photos from ${e.title}`} />
            </section>
          )}

          <section className="ev-sec" id="unfolds">
            <h2>How it <span className="serif" style={{ color: "var(--violet)" }}>unfolds</span></h2>
            <ol className="timeline">
              {e.steps.map((s, i) => (
                <motion.li key={s} initial={{ opacity: 0, x: -16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.12 }}>
                  <b>{s}</b>
                </motion.li>
              ))}
            </ol>
          </section>

          <section className="ev-sec" id="going">
            <h2>Who&apos;s <span className="serif" style={{ color: "var(--pink)" }}>coming</span></h2>
            <WhoComing planRef={e.id} seats={e.seats} />
          </section>

          <section className="ev-sec" id="host">
            <h2>Your <span className="serif" style={{ color: "var(--violet)" }}>host</span></h2>
            {hostTba(e) ? <div className="host-row"><div className="av" style={{ background: "#25302A" }}>?</div><div><span className="eyebrow">{CONFIG.brand} host</span><h3>Host will be assigned soon</h3><p className="muted">Host assignment is pending. A seat request is not a confirmation that a host or venue has been arranged. Check Your plans and this page for confirmed details before attending.</p></div></div>
            : e.hostId ? <RealHost key={`${e.id}:${e.hostId}`} id={e.hostId} planRef={e.id} /> : hosts.map((h: any) => (
              <Reveal key={h.name} className="host-row" style={{ marginBottom: 14 }}>
                <HostAv h={h} />
                <div><span className="eyebrow">{CONFIG.brand} host · verified</span><h3>{h.name} {e.hostId && <span className="verified" aria-label="Host profile available">✓</span>}</h3><p className="muted">{h.bio}</p></div>
              </Reveal>
            ))}
          </section>

          <section className="ev-sec" id="where">
            <h2>Where we&apos;ll <span className="serif" style={{ color: "var(--violet)" }}>meet</span></h2>
            <p className="muted" style={{ marginBottom: 12 }}>{e.area}, {city}. The circle shows the area, not the venue. The exact meeting spot appears in Your plans {paid ? "once payment is complete and your seat is confirmed" : "once your seat is confirmed"}.{spotTiming}</p>
            {(myReq?.status === "approved" || myReq?.status === "attended") && <ExactLocation planRef={e.id} />}
            <AreaMap center={[pt.lat, pt.lon]} zoom={pt.exact ? 14 : 12} radius={pt.exact ? 650 : 2500} height={240} />
            <a className="linkish" style={{ display: "inline-block", marginTop: 10 }} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.area}, ${city}`)}`} target="_blank" rel="noopener noreferrer">Explore the area ↗</a>
          </section>

          <BeforeYouGo e={e} city={city} payNote={payNote} confirmed={myReq?.status === "approved" || myReq?.status === "attended"} />
        </div>

        <aside className="book" id="book">
          <div className="book-top"><div className="amt">{priceShort(e)}</div><small>{priceLabel(e)}{e.priceType !== "free" && e.price > 0 ? " · refunded if you don't get a seat" : ""}</small></div>
          <div className="book-body">
            {!closed && !showStatus && !bookingError && !waText && <div className="booking-start"><p>{payNote}</p>{hostTba(e) && <p role="status"><b>Host assignment pending.</b> Check the confirmed host and meeting details before attending.</p>}<a className="btn btn-sun btn-block" href="#booking-form">{bookingCta} →</a><small>Request first · confirmation appears in Your plans.</small></div>}
            <ul className="facts">
              <li><span className="ic">📅</span><div><small>Date</small><b>{fmtDay(e.date)}</b></div></li>
              <li><span className="ic">⏰</span><div><small>Time</small><b>{e.time}{endLabel}</b></div></li>
              <li><span className="ic">📍</span><div><small>Area</small><b>{e.area}, {city}</b></div></li>
              {e.bookingClosesAt && <li><span className="ic">⏳</span><div><small>Requests close</small><b>{e.bookingClosesAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}</b></div></li>}
              <li><span className="ic">👥</span><div style={{ flex: 1 }}><small>Group</small><b>Up to {e.seats} · {audience}</b>
                <div className="meter"><motion.i initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: "easeOut" }} /></div>
                <small style={{ color: left <= 4 ? "#B3134B" : "var(--muted)" }}>{full ? `Full${counts ? ` · ${counts.waitlisted} on the waiting list` : " · join the waiting list"}` : `${left} of ${e.seats} seats left`}</small>
                {counts && counts.interested > 0 && <small className="muted" style={{ display: "block" }}>♥ {counts.interested} {counts.interested === 1 ? "person" : "people"} interested</small>}
              </div></li>
            </ul>

            <AnimatePresence mode="wait">
              {bookingError ? <div key="booking-error" role="alert">Couldn’t check your booking. <button type="button" onClick={loadMine}>Retry</button></div> : waText ? (
                <WhatsAppDone key="wa" text={waText} heading={`Almost there, ${name}!`} link={whatsappLink(waText)} />
              ) : !showStatus && closed ? (
                <motion.div key="closed" className="status-card s-closed" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                  <div className="st-ic">{state === "ended" ? "🏁" : "🔒"}</div>
                  <b>{closedTitle}</b>
                  <p>{closedText}</p>
                  {nextDate ? <Link className="btn btn-sun btn-sm" href={eventUrl(nextDate)}>Next date: {fmtDay(nextDate.date)} →</Link> : <Link className="btn btn-white btn-sm" href="/events/">See what&apos;s on →</Link>}
                </motion.div>
              ) : showStatus ? (
                <motion.div key="status" className={`status-card s-${myReq!.status}`} initial={{ opacity: 0, scale: 0.92, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: "spring", stiffness: 300, damping: 22 }}>
                  <motion.div className="st-ic" initial={{ rotate: -20, scale: 0.5 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 10, delay: 0.1 }}>{lapsed ? "⌛" : statusText(myReq!.status)[0]}</motion.div>
                  <b>{lapsed ? "Request closed" : myReq!.status === "waitlisted" && pos ? `You're #${pos} on the waiting list` : needsPay ? "Seat held" : statusText(myReq!.status)[1]}</b>
                  <p>{lapsed ? `The event started before your request was decided, so it was closed.${myReq!.paid_at ? " Check your refund status below or contact support." : " Nothing was charged."}` : needsPay ? "Pay to unlock your door pass." : statusText(myReq!.status)[2]}</p>
                  {(lapsed || myReq!.status === "declined") && nextDate && <Link className="btn btn-sun btn-sm" href={eventUrl(nextDate)}>Request the next date: {fmtDay(nextDate.date)} →</Link>}
                  {needsPay && closed && <p className="plan-note">The payment deadline has passed. Contact support about your seat.</p>}
                  {needsPay && !closed && <div className="pay-box"><b>Pay {due(myReq!.party_size)} to confirm</b>{requestError && <p role="alert">{requestError} <Link href="/saved/">Your plans</Link></p>}<small>UPI, QR, cards, netbanking or wallets via Razorpay.</small>
                    <motion.button whileTap={{ scale: 0.96 }} className="btn btn-sun btn-block" type="button" disabled={busy} onClick={payToConfirm}>{busy ? "Opening…" : "Pay & confirm my seat →"}</motion.button></div>}
                  {myReq!.paid_at && <p className="paid-tag">💳 Paid{myReq!.paid_amount ? " " + rupees(myReq!.paid_amount) : ""}{myReq!.refund_status === "refunded" ? " · refunded ↩" : myReq!.refund_status === "pending" ? " · refund processing ↩" : myReq!.refund_status === "failed" ? " · refund needs attention, contact support" : ""}</p>}
                  {!needsPay && (myReq!.status === "approved" || myReq!.status === "attended") && <>
                    <p className="drop-note">{Date.now() >= addressDropAt(e).getTime() ? "📍 Check the location section for venue details." : `📍 Exact spot drops ${fmtWhen(addressDropAt(e))}`}</p>
                    <div className="plan-btns" style={{ justifyContent: "center" }}><Link className="btn btn-ink btn-sm" href={`/ticket/?id=${e.id}`}>My door pass 🎫</Link><CalendarButton e={e} /><CommunityChatLink planRef={e.id} /></div>
                  </>}
                  {!lapsed && state !== "ended" && myReq!.status !== "declined" && myReq!.status !== "attended" && <button className="linkish" type="button" disabled={cancelling} onClick={cancel}>{myReq!.status === "approved" ? "I can't make it" : "Cancel my request"}</button>}
                </motion.div>
              ) : (
                <motion.form id="booking-form" key="form" onSubmit={request} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {auth.enabled && !auth.session && <p>Sign in to send a request. You can review the plan and price here first.</p>}
                  {auth.enabled ? (auth.me && <p>Booking as {auth.me.display_name} · <Link href="/profile/">Edit profile</Link></p>) : <div className="field"><label htmlFor="nm">Your name</label><input id="nm" required autoComplete="given-name" placeholder="First name is fine" value={name} onChange={(x) => setName(x.target.value)} /></div>}
                  {(!auth.enabled || auth.session) && <><div className="field"><label htmlFor="ice">{iceQuestion} <span>(optional)</span></label><textarea id="ice" maxLength={seatIcebreakerLimit(iceQuestion)} placeholder="A line or two is plenty" value={ice} onChange={(x) => setIce(x.target.value)} /></div>
                  <label className="check"><input type="checkbox" disabled={left === 1 && !friend} checked={friend} onChange={(x) => setFriend(x.target.checked)} /> {left === 1 ? "Only one seat left" : "I’m bringing a friend"}</label></>}
                  {e.priceType === "free" && <p><b>Booking fee: ₹0.</b> Activity/venue expenses are separate unless stated. Expected total: not specified.</p>}
                  {paid && !full && <p><b>{e.priceType === "estimate" ? "Estimated total" : "Total for " + (friend ? "2 seats" : "1 seat")}: {due(friend ? 2 : 1)}</b><br />{payNote} The team reviews your request after payment.{e.priceType === "reservation" && " Confirmed reservations are non-refundable."}</p>}
                  {requestError && <p role="alert">{requestError}{paid && <> <Link href="/saved/">Your plans</Link></>}</p>}
                  <motion.button whileTap={{ scale: 0.96 }} className="btn btn-sun btn-block" type="submit" disabled={busy || closed}>{closed ? "Requests are closed" : busy ? (paid && !full ? "Opening payment…" : "Sending…") : auth.enabled && !auth.session ? "Sign in to continue" : full ? "Join the waiting list (free)" : paid ? `Pay ${due(friend ? 2 : 1)} & request a seat` : "Request a seat"}{closed || busy ? "" : " →"}</motion.button>
                  {paid && !full && !closed && <p className="pay-hint">🔒 Secure payment by Razorpay: UPI / QR, cards, netbanking, wallets. <b>Full refund</b> if you don&apos;t get a seat.</p>}
                  {auth.enabled && (
                    <div className="priority">
                      <b>Seats go to the most complete profiles first.</b>
                      {score == null ? (auth.session ? null : <span>Log in and fill in your profile to move up the list.</span>) : <>
                        <span>Your profile score: <span className="score-pill">{score}/100</span></span>
                        {score < 100 ? <Link href="/profile/">Complete your profile →</Link> : <span>Top priority ✓</span>}
                      </>}
                    </div>
                  )}
                  <p className="fine">{!auth.enabled ? "Opens WhatsApp with your request. Your host confirms there, then you pay. Only your host sees your number."
                    : auth.session ? (paid && !full ? "You pay now to hold your place. The team confirms your seat, and if you don't get one, the full amount is refunded automatically. Only your host sees your number."
                      : paid ? "The waiting list is free. If a seat opens, you pay then to confirm it. Only your host sees your number."
                      : "After you send your request, check Your plans for updates. Your seat is confirmed once the team approves it.")
                    : (CONFIG.loginWithWhatsApp ? "You'll log in with Google or WhatsApp first." : "You'll log in with Google first.")}</p>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </aside>
      </div>

      {moreDates.length > 0 && <section className="sec" style={{ paddingBottom: 0 }} aria-labelledby="more-dates-heading">
        <div className="group-head"><h3 id="more-dates-heading">More dates for {e.title}</h3></div>
        <div className="grid">{moreDates.slice(0, 4).map((x, i) => <EventCard key={x.id} e={x} index={i} readable extra={<b>{fmtDay(x.date)}</b>} />)}</div>
        {moreDates.length > 4 && <details key={e.id}>
          <summary className="btn btn-white">Show all {moreDates.length} alternative dates</summary>
          <ul>{moreDates.slice(4).map((x) => <li key={x.id}><Link href={eventUrl(x)}>{fmtDay(x.date)} · {x.time}</Link></li>)}</ul>
        </details>}
      </section>}
      {others.length > 0 && <section className="sec"><div className="group-head"><h3>More plans to try</h3><Link className="btn btn-white btn-sm" href="/events/">Explore all →</Link></div><div className="grid">{others.map((x, i) => <EventCard key={x.id} e={x} index={i} />)}</div></section>}

      <div className={`mobile-book ${bookOnScreen ? "away" : ""}`} aria-hidden={bookOnScreen}><div><b>{priceShort(e)}</b> <small className="muted">{priceLabel(e)}</small><br /><small className="muted">{fmtDay(e.date)} · {e.time}</small></div><a tabIndex={bookOnScreen ? -1 : undefined} className={`btn btn-sm ${showStatus ? "btn-white" : "btn-sun"}`} href="#book">{bookingCta}</a></div>
    </div>
  );
}

/* "Before you go": where exactly to go (area, landmark, meeting point, address, map) and the practical facts, at a glance. */
function BeforeYouGo({ e, city, payNote, confirmed }: { e: MeetEvent; city: string; payNote: string; confirmed: boolean }) {
  const auth = useAuth();
  const real = e.key.startsWith("x");
  const meet = useMeetingInfo(auth.client, real ? e.id : null);
  const loc = useEventLocation(auth.client, real ? e.id : null, real && !!auth.session);
  const paidPlan = e.priceType !== "free" && e.price > 0;
  const lockText = `Unlocks once your seat is confirmed${paidPlan ? " and paid" : ""}`;
  const areaMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${e.area}, ${city}`)}`;
  const rows: [string, string, React.ReactNode, boolean?][] = [
    ["📍", "Area", `${e.area}, ${city}`],
    ["🏛️", "Landmark", meet?.landmark || "Shared with your confirmation", !meet?.landmark],
    ["🙋", "Meeting point", meet?.meeting_point || "Your host waits at the entrance. Look for the minglos card on the table.", !meet?.meeting_point],
    ["🏠", "Full address", loc?.allowed && loc.address ? loc.address : confirmed && loc?.allowed ? "Your host shares it before the plan" : `🔒 ${lockText}`, !(loc?.allowed && loc.address)],
    ["🗺️", "Map", loc?.allowed && loc.maps_url
      ? <a href={loc.maps_url} target="_blank" rel="noopener noreferrer">Open the exact pin in Google Maps ↗</a>
      : <a href={areaMaps} target="_blank" rel="noopener noreferrer">See the area in Google Maps ↗</a>],
  ];
  const facts: [string, string, React.ReactNode][] = [
    ["⏰", "When", <>{fmtDay(e.date)}, {e.time}{e.end ? ` to ${e.end}` : ""}. Arrive 10 minutes early.</>],
    ["💸", "Price", <><b>{priceShort(e)} {priceLabel(e)}.</b> {payNote}{e.priceType === "reservation" ? ` The reservation is non-refundable once confirmed.` : ""}</>],
    ["👥", "Who can come", <>{e.audience === "women" ? "Women only, 18+." : e.audience === "men" ? "Men only, 18+." : "Everyone 18+, mixed group."} Most people come alone, that&apos;s the point.</>],
    ["↩️", "Cancelling", "Can't make it? Cancel early so someone on the waiting list gets your seat. If we cancel, you get a full refund."],
    ["🆘", "Help on the day", <>Your host is there start to finish. <Link href="/safety/">Help &amp; safety</Link></>],
  ];
  return (
    <section className="ev-sec" id="before" style={{ border: 0 }}>
      <h2>Before <span className="serif" style={{ color: "var(--violet)" }}>you go</span></h2>
      <details className="byg-details">
        <summary><span>Practical details, address and help</span><span className="byg-details-toggle" aria-hidden="true">+</span></summary>
        <div className="byg-details-body">
          <div className="byg-loc">
            <div className="byg-loc-head"><b>How to find us</b>{!confirmed && real && <small>Address and pin unlock after confirmation</small>}</div>
            {rows.map(([ic, k, v, soft]) => (
              <div key={k} className="byg-row"><span className="byg-ic" aria-hidden="true">{ic}</span><div><small>{k}</small><p className={soft ? "soft" : ""}>{v}</p></div></div>
            ))}
          </div>
          <ul className="byg-facts">
            {facts.map(([ic, k, v]) => <li key={k}><span className="byg-ic" aria-hidden="true">{ic}</span><div><b>{k}</b><p>{v}</p></div></li>)}
          </ul>
        </div>
      </details>
    </section>
  );
}

/* Host of a real event (from the admin desk): photo, bio, rating out of 5 and what guests said. */
const TAG_LABEL: Record<string, string> = { welcome: "made people feel welcome", flowing: "kept it flowing", safe: "felt safe", fun: "so much fun", organised: "well organised" };

/** Section links that stick under the header while you scroll; the current section is highlighted. */
function SectionNav({ items, price, cta }: { items: [string, string][]; price: string; cta: string }) {
  const [on, setOn] = useState(items[0]?.[0] ?? "");
  const [stuck, setStuck] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hdr = document.querySelector(".site-header") as HTMLElement | null;
    const top = (hdr?.offsetHeight ?? 64) - 2;
    ref.current?.style.setProperty("--stick", top + "px");
    const els = items.map(([id]) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((xs) => {
      const vis = xs.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setOn(vis.target.id);
    }, { rootMargin: `-${top + 60}px 0px -55% 0px` });
    els.forEach((el) => io.observe(el));
    const onScroll = () => { const r = ref.current?.getBoundingClientRect(); setStuck(!!r && r.top <= top + 1); };
    onScroll(); window.addEventListener("scroll", onScroll, { passive: true });
    return () => { io.disconnect(); window.removeEventListener("scroll", onScroll); };
  }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // keep the highlighted chip visible inside the bar
  useEffect(() => {
    const nav = ref.current?.querySelector("nav"); const el = nav?.querySelector("a.on") as HTMLElement | null;
    if (nav && el) nav.scrollTo({ left: el.offsetLeft - nav.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [on]);
  return (
    <div ref={ref} className={`sec-nav${stuck ? " stuck" : ""}`}>
      <nav aria-label="On this page">{items.map(([id, label]) => <a key={id} href={`#${id}`} className={on === id ? "on" : ""}>{label}</a>)}</nav>
      <a className="sec-cta" href="#book"><b>{price}</b><span>{cta}</span></a>
    </div>
  );
}

function RealHost({ id, planRef }: { id: number; planRef: string }) {
  const auth = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [h, setH] = useState<{ name: string; bio: string; photo_url: string | null } | null>(null);
  const [r, setR] = useState<{ avg_rating: number; reviews: number } | null>(null);
  const [rev, setRev] = useState<{ rating: number; comment: string; first_name: string }[]>([]);
  const [tags, setTags] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!auth.client) return;
    let active = true; setLoaded(false);
    Promise.resolve(auth.client.from("host_profiles").select("name,bio,photo_url").eq("id", id).maybeSingle()).then(({ data }) => { if (active) { setH(data as typeof h); setLoaded(true); } }).catch(() => { if (active) { setH(null); setLoaded(true); } });
    auth.client.rpc("host_ratings", { p_ids: [id] }).then(({ data }) => { if (active) setR((data as (typeof r)[])?.[0] ?? null); });
    auth.client.rpc("host_tag_counts", { p_host_id: id }).then(({ data }) => { if (active) setTags((data as Record<string, number>) ?? {}); });
    auth.client.rpc("plan_reviews", { p_plan_ref: planRef }).then(({ data }) => { if (active) setRev(((data as typeof rev) ?? []).filter((x) => x.comment && Number(x.rating)>=1 && Number(x.rating)<=5).slice(0, 4)); });
    return () => { active = false; };
  }, [auth.client, id, planRef]);
  if (!loaded) return <div className="skeleton" style={{ minHeight: 90 }} />;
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

function EventIntro({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!text?.trim()) return null;
  const long = text.length > 165;
  const preview = text.slice(0, 155).replace(/\s+\S*$/, "").trimEnd();
  return (
    <div className={styles.intro}>
      <p id="event-intro">{long && !expanded ? preview + "…" : text}</p>
      {long && <button type="button" aria-expanded={expanded} aria-controls="event-intro" onClick={() => setExpanded(value => !value)}>
        {expanded ? "Show less" : "Read more"}
      </button>}
    </div>
  );
}

/** Tab title and schema.org Event data for one event page. */
function eventSeo(e: MeetEvent, left: number) {
  const city = cityName(e.city), url = `${CONFIG.siteUrl}${eventUrl(e)}`;
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const pic = e.photoUrl || e.image;
  const image = pic ? (/^https:\/\//.test(pic) ? pic : `${CONFIG.siteUrl}${pic.startsWith(base) ? pic.slice(base.length) : pic}`) : `${CONFIG.siteUrl}/og.png`;
  const about = (e.blurb || `A small hosted ${catOf(e.cat).label.toLowerCase()} plan for people coming solo.`).replace(/\s+/g, " ").trim();
  const upcoming = startsAt(e).getTime() > Date.now();
  return {
    title: `${e.title} · ${city} · ${CONFIG.brand}`,
    data: upcoming ? {
      "@context": "https://schema.org", "@type": "Event", name: e.title, description: about, url, image: [image],
      startDate: startsAt(e).toISOString(), endDate: endsAt(e).toISOString(),
      eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: { "@type": "Place", name: `${e.area}, ${city}`, address: { "@type": "PostalAddress", addressLocality: city, addressCountry: "IN" } },
      organizer: { "@type": "Organization", name: CONFIG.brand, url: `${CONFIG.siteUrl}/` },
      offers: { "@type": "Offer", url, price: e.priceType === "free" ? 0 : e.price, priceCurrency: "INR",
        availability: left > 0 ? "https://schema.org/InStock" : "https://schema.org/SoldOut" },
    } : undefined,
  };
}
