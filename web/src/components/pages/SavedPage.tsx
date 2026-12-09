"use client";
import { CommunityChatLink } from "../chat/CommunityChatLink";
import "../memories.css";
// /saved/ - "Your plans": seat requests with their status, door passes,
// calendar files, past plans and saved-for-later.
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { useIsHost } from "../host/useIsHost";
import { CalendarButton, InviteBox, hasDoorPass, STATUS_UI, needsPayment, useMyRequests, type MyRequest } from "../plans";
import { checkoutClosedMessage, payForSeat, rupees } from "@/lib/razorpay";
import { ExactLocation } from "../EventBits";
import { Empty, Poster } from "../ui";
import { ReviewBox, usePastBookedEvents } from "./ReviewBox";
import { PhotoStrip } from "../Photos";
import { burstFrom, buzz } from "../fx";
import { useEffect, useRef, useState } from "react";
import { type MeetEvent, addressDropAt, eventUrl, fmtWhen, hostLine, cityName, startsAt, endsAt, bookingState } from "@/lib/events";

export default function SavedPage() {
  const { ready, upcoming, byId, customLoaded, requests, savedIds, toggleSave, toast, confirm } = useApp();
  const auth = useAuth();
  const isHost = useIsHost();
  const reduceMotion = useReducedMotion();
  const { rows, setRows, reload, loadError } = useMyRequests();
  const pastEvents = usePastBookedEvents(rows, byId, customLoaded);
  const [chosenTab, setChosenTab] = useState<"upcoming" | "past" | "saved" | null>(null);
  const [now, setNow] = useState(Date.now);
  const [lastRemoved, setLastRemoved] = useState<string | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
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
    ? rows.filter((r) => r.status !== "cancelled").map((r) => ({ e: (byId(r.plan_ref) ?? pastEvents?.get(r.plan_ref))!, r })).filter((x) => x.e)
    : auth.enabled ? [] : requests.map((q) => ({ e: byId(q.id)!, r: null })).filter((x) => x.e);
  const cancelled = (rows ?? []).filter(r => r.status === "cancelled");
  const live = mine.filter((x) => endTime(x.e) > now).sort((a, b) => a.e.date.getTime() - b.e.date.getTime());
  const past = mine.filter((x) => endTime(x.e) <= now).sort((a, b) => b.e.date.getTime() - a.e.date.getTime());
  const actionNeeded = live.filter(({ e, r }) => needsPayment(e, r) && bookingState(e, now) === "open");
  const coming = live.filter(({ e }) => !actionNeeded.some(x => x.e.id === e.id));
  const nextPass = live.find((x) => hasDoorPass(x.e, x.r));
  const saved = upcoming.filter((e) => savedIds.includes(e.id));
  const tab = chosenTab ?? (live.length ? "upcoming" : past.length || cancelled.length ? "past" : "upcoming");
  const showEmptyTicket = !!lastRemoved && !savedIds.includes(lastRemoved) && !saved.length;
  useEffect(() => { if (tab === "saved" && showEmptyTicket) undoButton.current?.focus(); }, [tab, showEmptyTicket]);
  const loading = !loadError && (!ready || (auth.session && !rows && auth.enabled));
  const find = <Link className="btn btn-sun btn-sm" href="/events/" style={{ marginTop: 16 }}>Find a plan →</Link>;

  function removeSaved(id: string) {
    setLastRemoved(saved.length === 1 ? id : null);
    toggleSave(id);
  }

  function restoreSaved() {
    if (lastRemoved && !savedIds.includes(lastRemoved)) toggleSave(lastRemoved);
    setLastRemoved(null);
  }

  async function cancel(r: MyRequest) {
    if (!auth.client || cancelLock.current) return;
    cancelLock.current = true; setCancelling(true);
    try {
    const e = byId(r.plan_ref);
    const ok = await confirm({ title: r.status === "approved" ? "Give up your seat?" : "Cancel your request?", danger: true, ok: "Yes, cancel", cancel: "Keep my spot",
      body: `${e?.title ?? "This plan"}${r.status === "approved" ? ". Your seat goes to the next person on the waiting list." : ". You can request again later if seats are left."}` });
    if (!ok) return;
    const { data, error } = await auth.client.from("plan_requests").update({ status: "cancelled" }).eq("id", r.id).eq("status", r.status).select("id");
    if (error) return toast("Couldn't cancel: " + error.message);
    if (!data?.length) { reload(); return toast("Your booking changed. Status refreshed; cancellation was not confirmed."); }
    setRows((l) => l && l.map((x) => (x.id === r.id ? { ...x, status: "cancelled" } : x))); setChosenTab("past"); toast("Booking cancelled. Check History for the record. Isliye toh abhi tak single ho 😏"); buzz();
    } catch { toast("Couldn’t cancel. Check your connection and retry."); }
    finally { cancelLock.current = false; setCancelling(false); }
  }

  return (
    <div className="wrap your-plans">
      <section className="yp-heading">
        <div><h1>Your plans</h1><p>Bookings, passes and saved events.</p></div>
        {auth.session && <Link className="btn btn-white btn-sm yp-chats" href="/chat/">💬 All chats</Link>}
      </section>
      {isHost && <Link href="/host/?new=1" className="add-plan-cta"><span aria-hidden="true">＋</span><div><b>Add a plan</b><small>You&apos;re a host. Propose your next event.</small></div><i aria-hidden="true">→</i></Link>}
      <nav className="yp-tabs" aria-label="Your plans sections">
        {([["upcoming", "Upcoming", live.length], ["past", "History", past.length + cancelled.length], ["saved", "Saved", saved.length]] as const).map(([key, label, count]) =>
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setChosenTab(key)}>{label} <span>{count}</span></button>)}
      </nav>
      {loadError && <p role="alert">Couldn’t load your bookings. <button className="linkish" onClick={reload}>Retry</button></p>}
      <section hidden={tab !== "upcoming"} aria-label="Upcoming plans">
        {loading ? <div className="skeleton" style={{ minHeight: 140 }} /> : !loadError && <>
          {actionNeeded.length > 0 && <div className="yp-section"><div className="yp-section-head"><h2>Action needed</h2><span>{actionNeeded.length} booking{actionNeeded.length !== 1 ? "s" : ""}</span></div>
            <div className="plan-list">{actionNeeded.map(({e,r}, i) => <PlanRow key={e.id} e={e} r={r} i={i} cancelling={cancelling} onCancel={cancel} onPaid={reload} now={now} />)}</div></div>}
          {coming.length > 0 && <div className="yp-section"><div className="yp-section-head"><h2>Coming up</h2><span>{coming.length} plan{coming.length !== 1 ? "s" : ""}</span></div>
            <div className="plan-list">{coming.map(({e,r}, i) => <PlanRow key={e.id} e={e} r={r} i={i} cancelling={cancelling} onCancel={cancel} onPaid={reload} now={now} />)}</div></div>}
          {!live.length && <Empty title="No upcoming plans">{auth.enabled && !auth.session ? <>Log in to see your bookings.<div><button className="btn btn-sun btn-sm" onClick={() => auth.requireLogin("/saved/")}>Log in</button></div></> : <>Request a seat on any plan and track its status here.<div>{find}</div></>}</Empty>}
          {nextPass && <details className="yp-details yp-invite"><summary>Invite friends to your next plan</summary><InviteBox e={nextPass.e} /></details>}
        </>}
      </section>
      <section hidden={tab !== "past"} aria-label="Past and cancelled bookings">
        <div className="yp-section-head"><h2>Past plans</h2><span>{past.length} event{past.length !== 1 ? "s" : ""}</span></div>
        {loading ? <div className="skeleton" style={{minHeight:140}} /> : !loadError && (past.length ? <div className="plan-list past">{past.map(({ e, r }, i) => r?.status === "attended"
          ? <AttendedMemoryCard key={`${auth.session?.user.id}:${e.id}`} e={e} r={r} i={i} />
          : <PlanRow key={e.id} e={e} r={r} i={i} past />)}</div> : !cancelled.length && <Empty title="No past plans yet">Your completed plans and reviews will appear here.<div>{find}</div></Empty>)}
        {!loading && !loadError && cancelled.length > 0 && <section className="yp-section" aria-label="Cancelled bookings">
          <div className="yp-section-head"><h2>Cancelled bookings</h2><span>{cancelled.length} booking{cancelled.length === 1 ? "" : "s"}</span></div>
          <div className="plan-list past">{cancelled.map(r => {
            const event = byId(r.plan_ref);
            const refund = r.refund_status === "refunded" ? "Refunded" : r.refund_status === "pending" ? "Refund processing"
              : r.refund_status === "failed" ? "Refund needs attention. Contact support." : null;
            return <article key={r.id} className="plan-row is-past">
              {event ? <PlanHeader e={event} label="Cancelled" tone="neutral" /> : <div className="plan-txt">
                <b>Booking #{r.id}</b><span className="plan-status yp-neutral">Cancelled</span>
              </div>}
              {refund && <p className="paid-tag">{refund}</p>}
              <p className="plan-note">This booking no longer holds a seat.</p>
            </article>;
          })}</div>
        </section>}
      </section>
      <section hidden={tab !== "saved"} aria-label="Saved events">
        <div className="yp-section-head"><h2>Saved for later</h2><span>{saved.length} event{saved.length !== 1 ? "s" : ""}</span></div>
        {!ready ? <div className="skeleton" style={{minHeight:140}} /> : saved.length ? <div className="plan-list">{saved.map(e => <article className="plan-row" key={e.id}>
          <PlanHeader e={e} label="Saved" tone="neutral" />
          <div className="yp-actions"><Link className="btn btn-ink btn-sm" href={eventUrl(e)}>View event →</Link><button className="btn btn-white btn-sm" onClick={() => removeSaved(e.id)} aria-label={`Remove ${e.title} from saved`}>♡ Remove</button></div>
        </article>)}</div> : showEmptyTicket ? (
          <motion.div className="yp-empty-ticket" role="region" aria-label="Saved plans empty"
            initial={reduceMotion ? false : { opacity: 0, y: -20, rotate: -2 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ duration: .32 }}>
            <div role="status">
              <span className="yp-empty-ticket-label">Khaali ticket</span>
              <h3>Plan save karne aaye the, sab uda gaye?</h3>
              <p>Phir bologe, “Weekend pe kuch tha hi nahi.”</p>
            </div>
            <div className="yp-empty-ticket-actions">
              <button type="button" className="btn btn-white btn-sm" ref={undoButton} onClick={restoreSaved}>Undo</button>
              <Link className="btn btn-sun btn-sm" href="/events/">Plan dhundo</Link>
            </div>
          </motion.div>
        ) : <Empty title="Nothing saved yet">Tap the ♡ on any plan to save it for later.<div>{find}</div></Empty>}
      </section>
    </div>
  );
}

const endTime = (e: MeetEvent) => endsAt(e).getTime();

function PlanHeader({ e, label, tone }: {e: MeetEvent; label?: string; tone: string}) {
  return <Link href={eventUrl(e)} className="plan-main">
    <Poster e={e} badge={false} className="plan-thumb" />
    <span className="plan-txt">
      <small className="yp-date">{fmtWhen(startsAt(e))}</small>
      <b>{e.title}</b><small>{cityName(e.city)} · {e.area}</small>
      {label && <span className={`plan-status yp-${tone}`}>{label}</span>}
    </span><span className="yp-arrow" aria-hidden="true">›</span>
  </Link>;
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
      <PlanHeader e={e} label="Event ended · Attended" tone="neutral" />
      <div className="yp-actions"><CommunityChatLink planRef={e.id} /></div>
      {photos === null ? <div className="attended-photo-skeleton"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
        : photos.length ? <PhotoStrip photos={photos.map((src) => ({ src }))} label={`Photos from ${e.title}`} />
          : <p className="attended-no-photos">No event photos have been shared yet.</p>}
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
  if (at) return <span className="imin done">I&apos;m in ✅</span>;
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
    }}>I&apos;m in ✅</button>
  );
}

function PlanRow({ e, r, i, past = false, onCancel, onPaid, cancelling, now = Date.now() }: { e: MeetEvent; r: MyRequest | null; i: number; past?: boolean; onCancel?: (r: MyRequest) => void; onPaid?: () => void; cancelling?: boolean; now?: number }) {
  const auth = useAuth(); const { toast } = useApp();
  const [paying, setPaying] = useState(false);
  const paymentLock = useRef(false);
  const st = r ? STATUS_UI[r.status] : null;
  const unpaid = needsPayment(e, r);
  const paymentOpen = bookingState(e, now) === "open";
  const confirmed = hasDoorPass(e, r);
  const label = !r ? "Sent on WhatsApp" : r.refund_status === "refunded" ? "Refunded" : past ? (confirmed ? "Event ended" : unpaid ? "Event ended · unpaid" : st?.past)
    : unpaid ? (paymentOpen ? "Payment required" : "Payment deadline passed")
    : confirmed ? (r.status === "attended" ? "Checked in" : "✓ Confirmed") : r.status === "pending" ? "Requested · Awaiting approval" : st?.label;
  const tone = past ? "neutral" : unpaid || r?.status === "waitlisted" ? "amber" : confirmed ? "green" : "neutral";
  const amount = rupees(Math.round(e.price * (r?.party_size ?? 1) * 100));
  async function pay(ev: React.MouseEvent<HTMLButtonElement>) {
    if (!auth.client || !r || paymentLock.current) return;
    if (bookingState(e) !== "open") return toast("Payment closes one hour before the event.");
    const btn = ev.currentTarget; paymentLock.current = true; setPaying(true);
    try {
      const { seat, dismissedAmount } = await payForSeat(auth.client, { plan_ref: e.id, request_id: r.id, price_hint: e.price });
      setPaying(false);
      if (!seat) return toast(checkoutClosedMessage(dismissedAmount));
      burstFrom(btn, ["🎉", "🎫", "✨"]); toast(["approved","attended"].includes(seat.status) ? "Paid ✓ Your door pass is ready" : "Payment received. Check Your plans for your seat status."); onPaid?.();
    } catch (err) { toast("⚠️ " + (err as Error).message); }
    finally { paymentLock.current = false; setPaying(false); }
  }
  const drop = addressDropAt(e);
  const dropped = Date.now() >= drop.getTime();
  return (
    <motion.article className={`plan-row ${past ? "is-past" : ""}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -60 }} transition={{ type: "spring", stiffness: 220, damping: 22, delay: Math.min(i, 6) * 0.05 }}>
      <PlanHeader e={e} label={label} tone={tone} />
      {!past && unpaid && !paymentOpen && <p className="plan-note">Payment deadline passed. Contact support about your seat.</p>}
      {!past && unpaid && paymentOpen && (
        <div className="pay-box"><div className="yp-payline"><span>Approved by host or team</span><b>{amount}</b></div>
          <button className="btn btn-sun btn-block" disabled={paying} onClick={pay}>{paying ? "Opening…" : `Pay ${amount} to confirm →`}</button><small>Secure checkout via Razorpay</small></div>
      )}
      {r?.paid_at && <p className="paid-tag">💳 Paid{r.paid_amount ? " " + rupees(r.paid_amount) : ""}{r.refund_status === "refunded" ? " · refunded ↩" : r.refund_status === "pending" ? " · refund processing ↩" : r.refund_status === "failed" ? " · refund needs attention, contact support" : ""}</p>}
      {!past && confirmed && <div className="plan-acts">
        <div className="yp-actions"><Link className="btn btn-ink btn-sm" href={`/ticket/?id=${e.id}`}>View pass →</Link><CommunityChatLink planRef={e.id} /></div>
        {r?.status === "approved" && <><div className="plan-btns"><CalendarButton e={e} /><ImIn r={r} e={e} /></div><details className="yp-details"><summary>Booking details</summary>
          <p className="yp-host">{hostLine(e)}</p><ExactLocation planRef={e.id} compact />
          <span className="drop">{dropped ? "📍 Check event details for the exact spot" : `📍 Host shares the final details by ${fmtWhen(drop)}`}</span>
        </details></>}
      </div>}
      {past && confirmed && <div className="yp-actions"><CommunityChatLink planRef={e.id} /></div>}
      {!past && r?.status === "waitlisted" && <p className="plan-note">Check here for updates when a seat opens up.</p>}
      {!past && r?.status === "pending" && <p className="plan-note">Your status will update when the host or team responds.</p>}
      {!past && r?.status === "attended" && <p className="plan-note">You&apos;re checked in. Have the best time 💜</p>}
      {past && <ReviewBox event={e} booking={r} />}
      {!past && r && r.status !== "declined" && r.status !== "attended" && onCancel && <button className="linkish plan-cancel" disabled={cancelling} onClick={() => onCancel(r)}>{r.status === "approved" ? "I can't make it" : "Cancel my spot"}</button>}
    </motion.article>
  );
}
