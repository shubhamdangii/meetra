"use client";
import { ManualSeatPayment } from "../ManualSeatPayment";
import { responsiveImage } from "@/lib/responsive-images";
import { SavedSeatWatch, WaitlistOffer } from "../CommunityDiscovery";
import { CommunityChatLink } from "../chat/CommunityChatLink";
import { MyEventPhotoAlbums } from "../EventPhotoAlbums";
import "../memories.css";
function PlanPlaceholder() {
  return <div role="status" aria-label="Loading plans" className="mg-placeholder" style={{minHeight: 200}}><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div>;
}

// /saved/ - "Your plans": seat requests with their status, door passes,
// calendar files, past plans and saved-for-later.
import { bookingJourney } from "@/lib/booking-journey";
import { BOLLYTECH_REF, cancellationNotice } from "@/lib/booking-cancellation";
import { motion } from "framer-motion";
import Link from "next/link";
import { nextPlanAfterCancellation } from "@/lib/next-plans";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { useIsHost } from "../host/useIsHost";
import { CalendarButton, InviteBox, hasDoorPass, STATUS_UI, needsPayment, useMyRequests, type MyRequest } from "../plans";
import { rupees } from "@/lib/razorpay";
import { ExactLocation } from "../EventBits";
import { Empty, Poster } from "../ui";
import { ticketFacts } from "../ApprovedMinglosUi";
import { usePlanCount } from "@/lib/eventMedia";
import { ReviewBox, usePastBookedEvents } from "./ReviewBox";
import "./plan-history.css";
import { Lightbox } from "../Photos";
import { burstFrom, buzz } from "../fx";
import { useEffect, useRef, useState } from "react";
import { type MeetEvent, addressDropAt, eventUrl, fmtTime, fmtWhen, hostLine, cityName, startsAt, endsAt, bookingState } from "@/lib/events";

export default function SavedPage() {
  const { ready, upcoming, byId, customLoaded, requests, savedIds, toggleSave, toast, confirm, showPlanReaction } = useApp();
  const auth = useAuth();
  const isHost = useIsHost();
  const { rows, setRows, reload, loadError } = useMyRequests();
  const pastEvents = usePastBookedEvents(rows, byId, customLoaded);
  const [historyLimit, setHistoryLimit] = useState(10);
  const [cancelledLimit, setCancelledLimit] = useState(10);
  const [chosenTab, setChosenTab] = useState<"upcoming" | "pending" | "past" | "saved" | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const cancelLock = useRef(false);
  const [cancelling, setCancelling] = useState(false);

  // Logged in: the database is the truth. Logged out: requests saved on this device.
  const mine: { e: MeetEvent; r: MyRequest | null }[] = rows
    ? rows.filter((r) => r.status !== "cancelled" && r.status !== "declined").map((r) => ({ e: (byId(r.plan_ref) ?? pastEvents?.get(r.plan_ref))!, r })).filter((x) => x.e)
    : auth.enabled ? [] : requests.map((q) => ({ e: byId(q.id)!, r: null })).filter((x) => x.e);
  const cancelled = (rows ?? []).filter(r => r.status === "cancelled" || r.status === "declined");
  const live = mine.filter((x) => endTime(x.e) > now).sort((a, b) => a.e.date.getTime() - b.e.date.getTime());
  const past = mine.filter((x) => endTime(x.e) <= now).sort((a, b) => b.e.date.getTime() - a.e.date.getTime());
  const actionNeeded = live.filter(({ e, r }) => needsPayment(e, r) && e.verified === true && bookingState(e, now) === "open");
  // A pass is the existing authoritative confirmation rule, including refunds.
  // Anything not yet confirmed (approval, waitlist, payment or local request)
  // belongs in Pending. Do not change the request or payment status itself.
  const coming = live.filter(({ e, r }) => hasDoorPass(e, r));
  const pending = live.filter(({ e, r }) => !hasDoorPass(e, r));
  const waiting = pending.filter(x => !actionNeeded.includes(x));
  const nextPass = live.find((x) => hasDoorPass(x.e, x.r));
  const saved = upcoming.filter((e) => savedIds.includes(e.id));
  const tab = chosenTab ?? (actionNeeded.length ? "pending" : coming.length ? "upcoming" : pending.length ? "pending" : past.length || cancelled.length ? "past" : "upcoming");
  const guest = auth.enabled && auth.ready && !auth.session;
  const loading = !loadError && (!ready || (auth.enabled && !auth.ready) || (auth.session && !rows && auth.enabled));
  const logIn = <button className="btn btn-sun btn-sm" onClick={() => auth.requireLogin("/saved/")}>Log in</button>;
  const find = <Link className="btn btn-sun btn-sm" href="/events/" style={{ marginTop: 16 }}>Find a plan →</Link>;

  async function cancel(r: MyRequest) {
    if (!auth.client || cancelLock.current) return;
    cancelLock.current = true; setCancelling(true);
    try {
    const e = byId(r.plan_ref);
    let cancellationReason: string | null = null;
    const ok = await confirm({ reason: v=>{cancellationReason=v;}, title: r.status === "approved" ? "Give up your seat?" : "Cancel your request?", danger: true, ok: "Yes, cancel", cancel: "Keep my spot",
      body: `${e?.title ?? "This plan"}.${cancellationNotice(r, e?.priceType, r.plan_ref)}` });
    if (!ok) return;
    const { data, error } = await auth.client.from("plan_requests").update({ status: "cancelled", cancellation_reason:cancellationReason }).eq("id", r.id).eq("status", r.status).select("id");
    if (error) return toast("Couldn't cancel: " + error.message);
    if (!data?.length) { reload(); return toast("Your booking changed. Status refreshed; cancellation was not confirmed."); }
    setRows((l) => l && l.map((x) => (x.id === r.id ? { ...x, status: "cancelled" } : x))); setChosenTab("past"); reload(); if (r.plan_ref===BOLLYTECH_REF) toast("Booking cancelled. Check your payment review below."); else showPlanReaction({ kind: "cancelled", nextPlan: nextPlanAfterCancellation(upcoming, e) }); buzz();
    } catch { toast("Couldn’t cancel. Check your connection and retry."); }
    finally { cancelLock.current = false; setCancelling(false); }
  }

  return (
    <div className="wrap your-plans simple-plans" data-simple-plans data-customer-ui="plans" data-compact-footer data-page-pending={loading || !customLoaded ? "true" : undefined}>
      <section className="yp-heading">
        <h1>Your plans &amp; passes</h1>
        <div className="yp-utilities">
          {auth.session && <Link className="btn btn-white btn-sm yp-chats" href="/chat/">All chats</Link>}
          {isHost && <Link href="/host/?new=1" className="btn btn-white btn-sm">Add a plan</Link>}
        </div>
      </section>
      <nav className="yp-tabs" aria-label="Your plans sections">
        <div className="yp-primary-tabs">
          {([["upcoming", "Upcoming", coming.length], ["pending", "Pending", pending.length], ["past", "History", past.length + cancelled.length]] as const).map(([key, label, count]) =>
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setChosenTab(key)}>{label} {(!guest && !loading && !loadError) && <span>{count}</span>}</button>)}
        </div>
        <button type="button" className="yp-saved-shortcut" aria-pressed={tab === "saved"} onClick={() => setChosenTab("saved")}>Saved <span>{ready ? saved.length : "…"}</span></button>
      </nav>
      {loadError && <p role="alert" className="yp-load-error">Couldn’t load your bookings. <button className="linkish" onClick={reload}>Retry</button></p>}
      <section hidden={tab !== "upcoming"} aria-label="Upcoming plans">
        {loading ? <PlanPlaceholder /> : !loadError && <>
          {coming.length > 0 ? <div className="plan-list">{coming.map(({e,r}, i) => <PlanRow key={r?.id ?? e.id} e={e} r={r} i={i} cancelling={cancelling} onCancel={cancel} onPaid={reload} now={now} />)}</div>
            : <Empty title={guest ? "Log in to view your bookings and passes" : "No upcoming plans"}>{guest ? <>See your seat requests, confirmations and entry passes.<div className="plan-guest-actions">{logIn}{find}</div></> : <>Confirmed events and entry passes will appear here.<div>{find}</div></>}</Empty>}
          {nextPass && <details className="yp-details yp-invite"><summary>Invite friends to your next plan</summary><InviteBox e={nextPass.e} /></details>}
        </>}
      </section>
      <section hidden={tab !== "pending"} aria-label="Pending plans">
        {loading ? <PlanPlaceholder /> : !loadError && <>
          {actionNeeded.length > 0 && <div className="yp-section"><div className="yp-section-head"><h2>Action needed</h2></div>
            <div className="plan-list">{actionNeeded.map(({e,r}, i) => <PlanRow key={r?.id ?? e.id} e={e} r={r} i={i} cancelling={cancelling} onCancel={cancel} onPaid={reload} now={now} />)}</div></div>}
          {waiting.length > 0 && <div className="yp-section"><div className="yp-section-head"><h2>Pending requests</h2></div>
            <div className="plan-list">{waiting.map(({e,r}, i) => <PlanRow key={r?.id ?? e.id} e={e} r={r} i={i} cancelling={cancelling} onCancel={cancel} onPaid={reload} now={now} />)}</div></div>}
          {!pending.length && <Empty title={guest ? "Log in to view your seat requests" : "No pending requests"}>{guest ? <div>{logIn}</div> : <>Pending approvals, waitlists and payments will appear here.<div>{find}</div></>}</Empty>}
        </>}
      </section>
      <section className="yp-history" hidden={tab !== "past"} aria-label="Past and cancelled bookings">
        <MyEventPhotoAlbums />
        <div className="yp-section-head"><h2>Past plans</h2>{!guest && !loading && <span>{past.length} event{past.length !== 1 ? "s" : ""}</span>}</div>
        {loading ? <PlanPlaceholder /> : !loadError && (past.length ? <div className="plan-list past">{past.slice(0,historyLimit).map(({ e, r }, i) => r?.status === "attended"
          ? <AttendedMemoryCard key={`${auth.session?.user.id}:${e.id}`} e={e} r={r} i={i} />
          : <PlanRow key={e.id} e={e} r={r} i={i} past />)}</div> : !cancelled.length && <Empty title={guest ? "Log in to view your booking history" : "No past plans yet"}>{guest ? <>See your completed and cancelled bookings.<div>{logIn}</div></> : <>After your first meetup, come back here to leave a review.<div>{find}</div></>}</Empty>)}
        {past.length > historyLimit && <button className="btn btn-white" onClick={() => setHistoryLimit(n => n+10)}>Load more past plans ({past.length-historyLimit})</button>}
        {!loading && !loadError && cancelled.length > 0 && <section className="yp-section" aria-label="Closed bookings">
          <div className="yp-section-head"><h2>Closed bookings</h2><span>{cancelled.length} booking{cancelled.length === 1 ? "" : "s"}</span></div>
          <div className="plan-list past">{cancelled.slice(0,cancelledLimit).map(r => {
            const event = byId(r.plan_ref) ?? pastEvents?.get(r.plan_ref);
            const label = r.status === "declined" ? "Declined" : r.auto_closed_at ? "Payment window expired" : "Cancelled";
            const refund = r.refund_status === "refunded" ? "Refunded" : r.refund_status === "pending" ? "Refund processing"
              : r.refund_status === "failed" ? "Refund needs attention. Contact support." : null;
            return <article key={r.id} className="plan-row is-past">
              {event ? <HistoryHeader e={event} label={label} /> : <div className="plan-txt">
                <b>Previous booking</b><span className="plan-status yp-neutral">{label}</span>
              </div>}
              {!r.is_complimentary && r.plan_ref===BOLLYTECH_REF && (r.status==="cancelled" || !!r.refund_status) ? <ManualSeatPayment key={r.id} id={r.id}/>:refund && <p className="paid-tag">{refund}</p>}
              {r.status==="declined" && !r.refund_status && <p className="plan-note">If you paid against this booking, contact support to reconcile it.</p>}
              <p className="plan-note">This booking no longer holds a seat.</p>
            </article>;
          })}</div>
        {cancelled.length > cancelledLimit && <button className="btn btn-white" onClick={() => setCancelledLimit(n => n+10)}>Load more closed bookings</button>}</section>}
      </section>
      <section hidden={tab !== "saved"} aria-label="Saved events">
        <div className="yp-section-head"><h2>Saved for later</h2><span>{saved.length} event{saved.length !== 1 ? "s" : ""}</span></div>
        {!ready ? <PlanPlaceholder /> : saved.length ? <div className="plan-list">{saved.map(e => <article className="plan-row" key={e.id}>
          <PlanHeader e={e} label="Saved" tone="neutral" saved now={now} />
          <div className="yp-actions"><Link className="btn btn-ink btn-sm" href={eventUrl(e)}>View event →</Link>{bookingState(e,now)==="open"&&<SavedPlanSeatAlert event={e}/>}<button className="btn btn-white btn-sm" onClick={() => toggleSave(e.id, saved.length === 1)} aria-label={`Remove ${e.title} from saved`}>♡ Remove</button></div>
        </article>)}</div> : <Empty title="Nothing saved yet">Found a plan you like? Tap ♡ to keep it here.<div>{find}</div></Empty>}
      </section>
    </div>
  );
}

// New alerts are offered only when live approved-seat counts confirm a full event.
// An existing subscription can still be turned off after a seat becomes free.
function SavedPlanSeatAlert({event}:{event:MeetEvent}) {
  const count=usePlanCount(event.id,event.key.startsWith("x"));
  const full=!!count&&Number.isFinite(event.seats)&&event.seats>0&&count.approved_seats>=event.seats;
  return <SavedSeatWatch eventId={event.id} canSubscribe={full}/>;
}

const endTime = (e: MeetEvent) => endsAt(e).getTime();

function PlanHeader({ e, label, tone, saved = false, partySize, now = Date.now() }: {e: MeetEvent; label?: string; tone: string; saved?: boolean; partySize?: number; now?: number}) {
  const facts = ticketFacts(e);
  const count = usePlanCount(e.id, saved && e.key.startsWith("x"));
  const remaining = count && Number.isFinite(e.seats) && e.seats > 0
    ? Math.max(0, e.seats - count.approved_seats) : null;
  const availability = bookingState(e, now) !== "open" ? "Booking closed"
    : remaining === null ? "Booking open · Check availability"
    : remaining === 0 ? "Full · join the waitlist" : `${remaining} of ${e.seats} seats left`;
  const start = startsAt(e);
  return <Link href={eventUrl(e)} className="plan-main yp-simple-header" data-plan-ticket="member">
    <Poster e={e} badge={false} className="plan-thumb" />
    <span className="plan-txt">
      <b>{e.title}</b>
      <small className="yp-date"><time data-ticket-date dateTime={start.toISOString()}>{historyDate.format(start)}</time> · <span data-plan-time>{facts.time}</span></small>
      <small data-plan-place>{facts.place}</small>
      <small data-plan-host>{facts.host}{facts.audience && ` · ${facts.audience}`}</small>
      <small data-plan-price><strong>{facts.price}</strong> · {facts.listedFee}</small>
      {partySize != null && partySize > 0 && <small>{partySize} {partySize === 1 ? "guest" : "guests"} on this request</small>}
      {saved && <small data-plan-availability>{availability}</small>}
      {label && <span className={`plan-status yp-${tone}`}>{label}</span>}
    </span>
    <span aria-hidden="true" className="yp-chevron">›</span>
  </Link>;
}

const historyDate = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric"
});

function HistoryHeader({ e, label, attended = false }: { e: MeetEvent; label?: string; attended?: boolean }) {
  const start = startsAt(e);
  const facts = ticketFacts(e);
  return <Link className="history-link" href={eventUrl(e)}>
    <span className="history-meta">
      <time dateTime={start.toISOString()}>{historyDate.format(start)}</time>
      {label && <span className={attended ? "history-badge checked" : "history-badge"}>{label}</span>}
    </span>
    <div className="history-body">
      <Poster e={e} badge={false} className="plan-thumb" />
      <span className="history-copy">
        <b>{e.title}</b>
        <span data-plan-place>{facts.place}</span>
        <span data-plan-time>{facts.time}</span>
        <span data-plan-host>{facts.host}</span>
        <span data-plan-price>Listed price: {facts.price} · {facts.listedFee}</span>
      </span>
      <span aria-hidden="true" className="history-chevron">›</span>
    </div>
  </Link>;
}

function MemoryPreviews({ photos, title }: { photos: string[]; title: string }) {
  const [index, setIndex] = useState<number | null>(null);
  return <>
    <div className="history-photos" role="group" aria-label={`Photos from ${title}`}>
      {photos.slice(0,4).map((src,i) => <button key={i} type="button" aria-label={`Open photo ${i+1} of ${photos.length} from ${title}`} onClick={()=>setIndex(i)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} {...responsiveImage(src, "(max-width: 600px) 24vw, 160px")} decoding="async" alt="" loading="lazy" />
        {i === 3 && photos.length > 4 && <span>+{photos.length-4}</span>}
      </button>)}
    </div>
    <Lightbox photos={photos.map(src=>({src, caption:title, memory:true}))} index={index} onIndex={setIndex}/>
  </>;
}

function AttendedMemoryCard({ e, r, i }: { e: MeetEvent; r: MyRequest; i: number }) {
  const auth = useAuth();
  const [photos, setPhotos] = useState<string[] | null>(null);
  useEffect(() => {
    if (!auth.client) { setPhotos([]); return; }
    let active = true;
    auth.client.from("event_photos").select("url").eq("plan_ref", e.id).order("taken_at").limit(12)
      .then(({ data }) => { if (active) setPhotos(((data ?? []) as { url: string }[]).map((p) => p.url)); }, () => { if (active) setPhotos([]); });
    return () => { active = false; };
  }, [auth.client, e.id]);
  return (
    <motion.article className="plan-row is-past attended-memory" layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }}>
      <HistoryHeader e={e} label="Attended" attended />
      <div className="yp-actions"><CommunityChatLink planRef={e.id} /></div>
      {photos === null ? <div className="attended-photo-skeleton"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
        : photos.length ? <MemoryPreviews photos={photos} title={e.title} />
          : <p className="attended-no-photos">No photos shared yet.</p>}
      <ReviewBox event={e} booking={r} />
    </motion.article>
  );
}

/** "I'm in ✅": re-confirm you're still coming (opens 3 days before the plan). Hosts see it on their door list. */
function ImIn({ r, e }: { r: MyRequest; e: MeetEvent }) {
  const auth = useAuth(); const { toast } = useApp();
  const [at, setAt] = useState<string | null>(r.reconfirmed_at ?? null);
  const [busy, setBusy] = useState(false);
  const msLeft = startsAt(e).getTime() - Date.now();
  if (msLeft <= 0 || msLeft > 3 * 864e5) return null;
  if (at) return <span className="imin done">Confirm attendance</span>;
  return (
    <button type="button" className="btn btn-sun btn-sm imin" disabled={busy} onClick={async (ev) => {
      if (!auth.client) return;
      const btn = ev.currentTarget; setBusy(true);
      try {
      const { data, error } = await auth.client.rpc("reconfirm_seat", { p_request_id: r.id });
      setBusy(false);
      if (error) return toast("⚠️ " + error.message);
      setAt(String(data)); burstFrom(btn, ["✅", "🙌", "✨"], 10); toast("Your host knows you're coming ✓");
      } catch { toast("Couldn’t reconfirm. Please retry."); } finally { setBusy(false); }
    }}>Confirm attendance</button>
  );
}

function PlanRow({ e, r, i, past = false, onCancel, onPaid, cancelling, now = Date.now() }: { e: MeetEvent; r: MyRequest | null; i: number; past?: boolean; onCancel?: (r: MyRequest) => void; onPaid?: () => void; cancelling?: boolean; now?: number }) {
  const st = r ? STATUS_UI[r.status] : null;
  const unpaid = needsPayment(e, r);
  const manual = e.price > 0 && e.priceType !== "free";
  const paymentOpen = e.verified === true && bookingState(e, now) === "open";
  const confirmed = hasDoorPass(e, r);
  const label = !r ? "Contact team to confirm" : r.refund_status === "refunded" ? "Refunded" : r.refund_status === "pending" ? "Refund processing" : r.refund_status === "failed" ? "Refund needs attention" : past ? (confirmed ? "Event ended" : unpaid ? "Event ended · unpaid" : st?.past)
    : unpaid ? (paymentOpen ? (manual ? "Seat held · payment needed" : "Payment required") : e.verified !== true && bookingState(e, now) === "open" ? "Confirmation pending" : "Payment deadline passed")
    : confirmed ? (r.status === "attended" ? "Checked in" : "✓ Confirmed") : r.status === "pending" ? "Awaiting approval" : st?.label;
  const tone = past ? "neutral" : unpaid || r?.status === "waitlisted" || r?.status === "pending" ? "amber" : confirmed ? "green" : "neutral";
  const drop = addressDropAt(e);
  const dropped = Date.now() >= drop.getTime();
  return (
    <motion.article className={`plan-row ${past ? "is-past" : ""}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -60 }} transition={{ type: "spring", stiffness: 220, damping: 22, delay: Math.min(i, 6) * 0.05 }}>
      {past ? <HistoryHeader e={e} label={label} /> : <PlanHeader e={e} label={label} tone={tone} partySize={r?.party_size} now={now} />}
      {!past && r && e.id!==BOLLYTECH_REF && (confirmed ? <details className="yp-details yp-progress"><summary>Booking progress</summary><BookingJourney e={e} r={r} paymentOpen={paymentOpen} /></details> : <BookingJourney e={e} r={r} paymentOpen={paymentOpen} />)}
      {!past && unpaid && !paymentOpen && <p className="plan-note">{e.verified !== true && bookingState(e, now) === "open" ? "Payment opens once host and venue details are confirmed." : "Payment deadline passed. Contact support about your seat."}</p>}
      {!past && unpaid && paymentOpen && e.id!==BOLLYTECH_REF && <p className="plan-note">Minglos collects payment for the independent host. Paid seats are non-refundable if you cancel. If the organiser cancels, we initiate a full refund within 3–5 working days. <Link href="/refunds/">Refund rules</Link> · <Link href="/terms/">Terms</Link> · <Link href="/delivery/">Pass delivery</Link></p>}
      {!past && unpaid && r && <ManualSeatPayment key={r.id} id={r.id} onConfirmed={onPaid} />}
      {r?.is_complimentary && <p className="paid-tag">Complimentary creator pass · ₹0</p>}
      {r?.paid_at && <p className="paid-tag">💳 Paid{r.paid_amount ? " " + rupees(r.paid_amount) : ""}{r.refund_status === "refunded" ? " · refunded ↩" : r.refund_status === "pending" ? " · refund processing ↩" : r.refund_status === "failed" ? " · refund needs attention, contact support" : ""}</p>}
      {!past && confirmed && <div className="plan-acts">
        <div className="yp-actions"><Link className="btn btn-ink btn-sm" href={`/ticket/?id=${e.id}`}>View pass →</Link><CommunityChatLink planRef={e.id} /></div>
        {r?.status === "approved" && <><div className="plan-btns"><CalendarButton e={e} /><ImIn r={r} e={e} /></div><details className="yp-details"><summary>Booking details</summary>
          <p className="yp-host">{hostLine(e)}</p>{dropped && <ExactLocation key={e.id} planRef={e.id} compact />}
          <span className="drop">{dropped ? "📍 Check event details for the exact spot" : `📍 Host shares the final details by ${fmtWhen(drop)}`}</span>
        </details></>}
      </div>}
      {past && confirmed && <div className="yp-actions"><CommunityChatLink planRef={e.id} /></div>}
      {!past && r?.status === "waitlisted" && <p className="plan-note">Once a seat opens, our team will review your request. Please also check your Spam, Junk or Promotions folder for email updates.</p>}
      {!past && r?.status==="pending" && <WaitlistOffer requestId={r.id}/>}
      {!past && r?.status === "pending" && <p className="plan-note">{r.is_complimentary ? "Your creator request is awaiting host or Minglos approval. Your entry QR unlocks after approval. No payment needed." : manual ? "Your seat is not confirmed yet. Once approved, check Your Plans, WhatsApp or email for the official payment instructions. You do not need to fill in a transaction number." : "Your seat is not confirmed yet. Once our team approves, check Your plans and your verified email for the next steps. Please also check your Spam, Junk or Promotions folder."}</p>}
      {!past && r?.status === "attended" && <p className="plan-note">You&apos;re checked in. Have the best time 💜</p>}
      {past && <ReviewBox event={e} booking={r} />}
      {!past && r && r.status !== "declined" && r.status !== "attended" && onCancel && <button className="linkish plan-cancel" disabled={cancelling} onClick={() => onCancel(r)}>{r.status === "approved" ? "I can't make it" : "Cancel my spot"}</button>}
    </motion.article>
  );
}

function BookingJourney({e,r,paymentOpen}:{e:MeetEvent;r:MyRequest;paymentOpen:boolean}) {
  const progress=bookingJourney(e,r,paymentOpen);
  if(!progress)return null;
  return <section className="booking-journey" aria-label="Booking journey"><h3>Booking journey</h3><ol>{progress.steps.map((step,i)=><li key={step.label} data-state={step.state} aria-current={step.state==="current"?"step":undefined}><span className="journey-dot" aria-hidden="true">{step.state==="done"?"✓":step.state==="current"?"●":i+1}</span><span>{step.label}</span><span className="sr">: {step.state}</span></li>)}</ol><small>{progress.note}</small></section>;
}

