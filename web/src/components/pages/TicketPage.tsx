"use client";
// /ticket/?id=<plan> - the door pass for a plan you're confirmed on.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ReviewBox, usePastBookedEvents } from "./ReviewBox";
import { EventPhotoAlbumLink } from "../EventPhotoAlbums";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { CalendarButton, DoorPass, hasDoorPass, InviteBox, STATUS_UI, needsPayment, useMyRequests } from "../plans";
import SeatApprovedTicket from "../SeatApprovedTicket";
import { CONFIG } from "@/lib/config";
import { BOLLYTECH_REF } from "@/lib/booking-cancellation";
import { addressDropAt, eventUrl, fmtWhen } from "@/lib/events";
import styles from "./TicketPage.module.css";

export default function TicketPage() {
  const id = useSearchParams().get("id") ?? "";
  const { ready, byId, customLoaded } = useApp();
  const auth = useAuth();
  const { rows, loadError, reload } = useMyRequests();
  const pastEvents = usePastBookedEvents(rows?.filter(x => x.plan_ref === id), byId, customLoaded);
  const e = byId(id) ?? pastEvents?.get(id);
  const r = rows?.find((x) => x.plan_ref === id && !x.bollytech_tier_closed && x.status !== "cancelled" && (id !== BOLLYTECH_REF || x.status !== "declined")) ?? rows?.find((x) => x.plan_ref === id);
  const unpaid = needsPayment(e, r);
  const ok = hasDoorPass(e, r);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const tick = () => setNow(Date.now()); const timer = setInterval(tick, 30000); document.addEventListener("visibilitychange", tick); return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); }; }, []);

  if (loadError || r?.bollytech_closure_unknown) return <p className="wrap" role="alert">Couldn’t load your pass. <button onClick={reload}>Retry</button></p>;
  if (!ready || (auth.enabled && auth.session && !rows) || (!e && auth.me && r && !r.bollytech_tier_closed && ["approved", "attended"].includes(r.status) && (!customLoaded || !pastEvents))) return <div className="wrap" style={{ padding: "60px 20px" }}><div className="skeleton" style={{ minHeight: 480, maxWidth: 420, margin: "0 auto" }} /></div>;
  if (auth.enabled && !auth.session) return (
    <section className="wrap page-hero"><h1>Log in to see <span className="serif">your pass.</span></h1>
      <div style={{ marginTop: 24 }}><button className="btn btn-sun" onClick={() => auth.requireLogin(`/ticket/?id=${id}`)}>Log in →</button></div></section>
  );
  if (!e || !ok) return (
    <section className="wrap page-hero">
      <h1>No pass <span className="serif">here yet.</span></h1>
      <p>{(r?.status === "cancelled" || r?.bollytech_tier_closed) ? "Your booking was cancelled. Your old pass is no longer valid for entry." : r?.status === "declined" && id === BOLLYTECH_REF ? "This booking was declined. If rejoining is still available, start a new booking on the event page." : unpaid && e ? e.id === "x1139-bhilwara-20261226" ? "Complete payment on the event page. Your entry QR appears after verification." : e.paymentMode === "whatsapp" ? `Your seat at ${e.title} is awaiting WhatsApp payment verification. Your pass appears after confirmation.` : `A seat at ${e.title} is yours. Pay in Your plans to confirm it, then your door pass appears here.` : r && e ? `Your status for ${e.title}: ${STATUS_UI[r.status]?.label ?? r.status}. The door pass appears once you're in.` : "Door passes appear once the team confirms your seat."}</p>
      <div style={{ marginTop: 24, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link className="btn btn-sun" href="/saved/">Your plans →</Link>{e && <Link className="btn btn-white" href={eventUrl(e)}>See the plan</Link>}
      </div>
    </section>
  );
  const name = auth.me?.display_name && auth.me.display_name !== "New member" ? auth.me.display_name.split(" ")[0] : "Guest";
  const drop = addressDropAt(e);
  return (
    <div className={`wrap ticket-wrap ${styles.page}`}>
      <Link className="btn btn-white btn-sm back-btn" href="/saved/">‹ Your plans</Link>
      <div className={styles.columns}>
        <div className={styles.column}>
          {r?.status === "approved" && <SeatApprovedTicket key={r.id + ":" + e.id} requestId={r.id} eventId={e.id} />}
          <DoorPass e={e} name={name} reqId={r!.id} partySize={r!.party_size} used={r!.status === "attended"} />
        </div>
        <div className={styles.column}>
          <div className="ticket-facts">
            <p>{now >= drop.getTime() ? "📍 Check Plan details below for the exact spot." : <>📍 Exact spot arrives <b>{fmtWhen(drop)}</b>. Check Plan details below.</>}</p>
            <p>👋 Look for {CONFIG.brand}&apos;s host sign. Your host starts with a game, so nobody has to break the ice alone.</p>
            <div className="plan-btns"><CalendarButton e={e} /><Link className="btn btn-white btn-sm" href={eventUrl(e)}>Plan details</Link><Link className="btn btn-white btn-sm" href="/games/">🎲 Warm-up games</Link></div>
          </div>
          <EventPhotoAlbumLink planRef={e.id} />
          <ReviewBox event={e} booking={r} now={now} />
          <InviteBox e={e} />
        </div>
      </div>
    </div>
  );
}
