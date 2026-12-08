"use client";
import { CommunityChatLink } from "../chat/CommunityChatLink";
import "../memories.css";
// /saved/ - "Your plans": seat requests with their status, door passes,
// calendar files, past plans and saved-for-later.
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { useIsHost } from "../host/useIsHost";
import { CalendarButton, InviteBox, hasDoorPass, STATUS_UI, needsPayment, useMyRequests, type MyRequest } from "../plans";
import { payForSeat, rupees, verifyReturnedLink } from "@/lib/razorpay";
import { ExactLocation } from "../EventBits";
import { Empty, EventCard, EventGridSkeleton, Poster } from "../ui";
import { reviewWindow } from "@/lib/review-window";
import { PhotoStrip } from "../Photos";
import { burstFrom, buzz } from "../fx";
import { useEffect, useRef, useState } from "react";
import { type MeetEvent, addressDropAt, eventUrl, fmtWhen, hostLine, startsAt, endsAt, bookingState } from "@/lib/events";

export default function SavedPage() {
  const { ready, upcoming, byId, requests, savedIds, toast, confirm } = useApp();
  const auth = useAuth();
  const isHost = useIsHost();
  const { rows, setRows, reload, loadError } = useMyRequests();
  const callbackHandled=useRef("");
  useEffect(()=>{
    if (!auth.client || !auth.session || !auth.me) return;
    const url=new URL(window.location.href),link=url.searchParams.get("razorpay_payment_link_id");
    if(!link || !/^plink_[A-Za-z0-9]+$/.test(link) || callbackHandled.current===link)return;
    callbackHandled.current=link;
    void verifyReturnedLink(auth.client,link).then(result=>{
      if(result.request?.paid_at && ["approved","attended"].includes(result.request.status)) toast("Paid ✓ Your door pass is ready");
      else if(result.payment_status?.includes("refund")) toast("Payment recorded. Check refund status.");
      else toast("Payment confirmation pending. Your plans will update after verification.");
      for(const key of Array.from(url.searchParams.keys()))if(key.startsWith("razorpay_"))url.searchParams.delete(key);
      window.history.replaceState(null,"",url.pathname+url.search+url.hash);
    }).catch(()=>toast("Payment confirmation pending. Check Your plans before retrying.")).finally(reload);
  },[auth.client,auth.session,auth.me,reload,toast]);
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
    ? rows.filter((r) => r.status !== "cancelled").map((r) => ({ e: byId(r.plan_ref)!, r })).filter((x) => x.e)
    : auth.enabled ? [] : requests.map((q) => ({ e: byId(q.id)!, r: null })).filter((x) => x.e);
  const live = mine.filter((x) => endTime(x.e) > now).sort((a, b) => a.e.date.getTime() - b.e.date.getTime());
  const past = mine.filter((x) => endTime(x.e) <= now).sort((a, b) => b.e.date.getTime() - a.e.date.getTime());
  const nextPass = live.find((x) => hasDoorPass(x.e, x.r));
  const saved = upcoming.filter((e) => savedIds.includes(e.id));
  const find = <Link className="btn btn-sun btn-sm" href="/events/" style={{ marginTop: 16 }}>Find a plan →</Link>;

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
    setRows((l) => l && l.map((x) => (x.id === r.id ? { ...x, status: "cancelled" } : x))); toast("Cancelled ✓ We've let the host know"); buzz();
    } catch { toast("Couldn’t cancel. Check your connection and retry."); }
    finally { cancelLock.current = false; setCancelling(false); }
  }

  return (
    <div className="wrap">
      <section className="page-hero">
        <span className="eyebrow">Your plans</span>
        {auth.session && <Link className="btn btn-white btn-sm" href="/chat/">💬 All community chats</Link>}
        <h1>Your little <span className="serif">calendar.</span></h1>
        <p>{rows ? "Requests, waitlists and door passes live here." : "Seats you've asked for and plans you've saved. Log in to see your door passes."}</p>
        {nextPass && (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", delay: 0.3 }}>
            <Link className="pass-chip" href={`/ticket/?id=${nextPass.e.id}`}><b>🎫 Open door pass</b><span>{nextPass.e.title}</span></Link>
          </motion.div>
        )}
      </section>

      {isHost && (
        <Link href="/host/?new=1" className="add-plan-cta"><span aria-hidden="true">＋</span><div><b>Add a plan</b><small>You&apos;re a host. Propose your next event.</small></div><i aria-hidden="true">→</i></Link>
      )}
      <div className="group">
        <div className="group-head"><h3>Coming up</h3><span>{live.length ? `${live.length} plan${live.length > 1 ? "s" : ""}` : ""}</span></div>
        {loadError ? <p role="alert">Couldn’t load your bookings. <button className="linkish" onClick={reload}>Retry</button></p> : !ready || (auth.session && !rows && auth.enabled) ? <div className="skeleton" style={{ minHeight: 140 }} /> : live.length ? (
          <div className="plan-list">
            <AnimatePresence>
              {live.map(({ e, r }, i) => <PlanRow key={e.id} e={e} r={r} i={i} cancelling={cancelling} onCancel={cancel} onPaid={reload} />)}
            </AnimatePresence>
          </div>
        ) : <Empty title="No plans yet.">Request a seat on any plan and it shows up here with its status.<div>{find}</div></Empty>}
      </div>

      {nextPass && <div className="group"><InviteBox e={nextPass?.e} /></div>}

      <div className="group">
        <div className="group-head"><h3>Saved for later ♥</h3><span>{saved.length ? `${saved.length} saved` : ""}</span></div>
        {!ready ? <EventGridSkeleton count={3} /> : saved.length ? <div className="grid">{saved.map((e, i) => <EventCard key={e.id} e={e} index={i} />)}</div>
          : <Empty title="Nothing saved yet.">Tap the ♡ on any plan, or swipe right on <Link href="/swipe/" style={{ textDecoration: "underline" }}>Discover</Link>.<div>{find}</div></Empty>}
      </div>

      {past.length > 0 && (
        <div className="group">
          <div className="group-head"><h3>Past plans</h3><span>{past.length}</span></div>
          <div className="plan-list past">{past.map(({ e, r }, i) => r?.status === "attended"
            ? <AttendedMemoryCard key={`${auth.session?.user.id}:${e.id}`} e={e} r={r} i={i} />
            : <PlanRow key={e.id} e={e} r={r} i={i} past />)}</div>
        </div>
      )}
    </div>
  );
}

const endTime = (e: MeetEvent) => endsAt(e).getTime();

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
    <motion.article className="attended-memory" layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }}>
      <h3>{e.title.split(" · ")[0]}</h3>
      <CommunityChatLink planRef={e.id} />
      {photos === null ? <div className="attended-photo-skeleton"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
        : photos.length ? <PhotoStrip photos={photos.map((src) => ({ src }))} label={`Photos from ${e.title}`} />
          : <p className="attended-no-photos">No event photos have been shared yet.</p>}
      {reviewWindow(e, r.checked_in_at) !== "open" ? <p className="plan-note">{reviewWindow(e, r.checked_in_at) === "closed" ? "Review period closed." : "You can review this meetup 30 minutes after it starts."}</p> : <RateBox key={`${auth.session?.user.id}:${e.id}`} planRef={e.id} hostAssigned={!!e.hostId} />}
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
export const REVIEW_TAGS: [string, string][] = [["welcome", "made me feel welcome"], ["flowing", "kept it flowing"], ["safe", "felt safe"], ["fun", "so much fun"], ["organised", "well organised"]];

function PlanRow({ e, r, i, past = false, onCancel, onPaid, cancelling }: { e: MeetEvent; r: MyRequest | null; i: number; past?: boolean; onCancel?: (r: MyRequest) => void; onPaid?: () => void; cancelling?: boolean }) {
  const auth = useAuth(); const { toast } = useApp();
  const [paying, setPaying] = useState(false);
  const paymentLock = useRef(false);
  const st = r ? STATUS_UI[r.status] : null;
  const unpaid = needsPayment(e, r);
  const paymentOpen = bookingState(e) === "open";
  const label = !r ? "Sent on WhatsApp 💬" : unpaid && !past ? (paymentOpen ? "Approved · payment pending 💳" : "Payment deadline passed") : past ? st?.past : st?.label;
  async function pay(ev: React.MouseEvent<HTMLButtonElement>) {
    if (!auth.client || !r || paymentLock.current) return;
    if (!paymentOpen) return toast("Payment closes one hour before the event.");
    const btn = ev.currentTarget; paymentLock.current = true; setPaying(true);
    try {
      const seat = await payForSeat(auth.client, { plan_ref: e.id, request_id: r.id, price_hint: e.price });
      setPaying(false);
      if (!seat) return toast("Opening Razorpay. Check Your plans after paying.");
      burstFrom(btn, ["🎉", "🎫", "✨"]); toast(["approved","attended"].includes(seat.status) ? "Paid ✓ Your door pass is ready" : "Payment received. Check Your plans for your seat status."); onPaid?.();
    } catch (err) { toast("⚠️ " + (err as Error).message); }
    finally { paymentLock.current = false; setPaying(false); }
  }
  const tone = !r ? "#E7F9EF" : past ? (r.status === "approved" || r.status === "attended" ? "#C9F5E4" : "#F1EEF6") : st?.tone;
  const drop = addressDropAt(e);
  const dropped = Date.now() >= drop.getTime();
  return (
    <motion.article className={`plan-row ${past ? "is-past" : ""}`} layout initial={{ opacity: 0, y: 24, rotate: i % 2 ? 1.5 : -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }}
      exit={{ opacity: 0, x: -60 }} transition={{ type: "spring", stiffness: 220, damping: 22, delay: Math.min(i, 6) * 0.05 }}>
      <Link href={eventUrl(e)} className="plan-main">
        <Poster e={e} badge={false} className="plan-thumb" />
        <span className="plan-txt">
          <small>{fmtWhen(startsAt(e))}</small>
          <b>{e.title}</b>
          <small>{e.area} · {hostLine(e)}</small>
          <motion.span className="plan-status" style={{ background: tone }} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 12, delay: 0.2 }}>{label}</motion.span>
        </span>
      </Link>
      {!past && unpaid && !paymentOpen && <p className="plan-note">Payment deadline passed. Contact support about your seat.</p>}
      {!past && unpaid && paymentOpen && (
        <div className="pay-box"><b>Request approved! Pay {rupees(e.price * r!.party_size * 100)} to confirm</b><small>UPI, QR, cards, netbanking or wallets via Razorpay.</small>
          <button className="btn btn-sun btn-block" disabled={paying} onClick={pay}>{paying ? "Opening…" : `Pay ${rupees(e.price * r!.party_size * 100)} & confirm →`}</button></div>
      )}
      {r?.paid_at && <p className="paid-tag">💳 Paid{r.paid_amount ? " " + rupees(r.paid_amount) : ""}{r.refund_status === "refunded" ? " · refunded ↩" : r.refund_status === "pending" ? " · refund processing ↩" : r.refund_status === "failed" ? " · refund needs attention, contact support" : ""}</p>}
      {!past && hasDoorPass(e, r) && r?.status === "approved" && (
        <div className="plan-acts">
          <ExactLocation planRef={e.id} />
          <span className="drop">{dropped ? "📍 Check event details for the exact spot" : `📍 Host shares the final details by ${fmtWhen(drop)}`}</span>
          <div className="plan-btns">
            <Link className="btn btn-ink btn-sm" href={`/ticket/?id=${e.id}`}>My door pass 🎫</Link>
            <CalendarButton e={e} />
            {r && <ImIn r={r} e={e} />}
          </div>
        </div>
      )}
      {hasDoorPass(e, r) && <CommunityChatLink planRef={e.id} />}
      {!past && r?.status === "waitlisted" && <p className="plan-note">Check here for updates when a seat opens up.</p>}
      {!past && r?.status === "pending" && <p className="plan-note">The team is building the table. Your status will update here.</p>}
      {!past && r?.status === "attended" && <p className="plan-note">You&apos;re checked in. Have the best time 💜</p>}
      {r?.status === "attended" && (reviewWindow(e,r.checked_in_at) === "open" ? <RateBox key={`${auth.session?.user.id}:${e.id}`} planRef={e.id} hostAssigned={!!e.hostId} /> : <p className="plan-note">{reviewWindow(e,r.checked_in_at) === "closed" ? "Review period closed." : "You can review this meetup 30 minutes after it starts."}</p>)}
      {!past && r && r.status !== "declined" && r.status !== "attended" && onCancel && <button className="linkish plan-cancel" disabled={cancelling} onClick={() => onCancel(r)}>{r.status === "approved" ? "I can't make it" : "Cancel my spot"}</button>}
    </motion.article>
  );
}

/* Only people who were checked in can rate the host (the database checks this too). */
function RateBox({ planRef, hostAssigned }: { planRef: string; hostAssigned: boolean }) {
  const auth = useAuth(); const { toast } = useApp();
  const [stars, setStars] = useState(0); const [hover, setHover] = useState(0); const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [done, setDone] = useState<number | null>(null); const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loaded, setLoaded] = useState(false), [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const sending = useRef(false), alive = useRef(true);
  const savedReview = useRef({ stars: 0, text: "", tags: [] as string[] });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!auth.client || !auth.me) return;
    let active = true; setLoaded(false); setError("");
    void Promise.resolve(auth.client.from("host_reviews").select("rating,comment,tags").eq("plan_ref", planRef).eq("user_id", auth.me.id).maybeSingle())
      .then(({ data, error }) => {
        if (!active) return; if (error) throw error;
        if (data) { const rating = Number(data.rating); const comment = data.comment ?? "", tags = Array.isArray(data.tags) ? data.tags : [];
          if (Number.isInteger(rating) && rating >= 1 && rating <= 5) { setDone(rating); setStars(rating); setText(comment); setTags(tags); savedReview.current = { stars: rating, text: comment, tags }; }
        }
        setLoaded(true);
      }).catch(() => { if (active) setError("Couldn’t load your review. Please retry."); });
    return () => { active = false; };
  }, [auth.client, auth.me?.id, planRef, revision]);
  async function send(ev: React.MouseEvent<HTMLButtonElement>) {
    if (!stars || !auth.client || !loaded || sending.current) return;
    const btn = ev.currentTarget, submitted = { stars, text: text.trim(), tags: [...tags] };
    sending.current = true; setBusy(true); setError("");
    try {
      const { error } = await auth.client.rpc("submit_review", { p_plan_ref: planRef, p_rating: submitted.stars, p_comment: submitted.text, p_tags: submitted.tags });
      if (error) throw error;
      if (!alive.current) return;
      savedReview.current = submitted; setDone(submitted.stars); setStars(submitted.stars); setText(submitted.text); setTags(submitted.tags); setEditing(false);
      burstFrom(btn, ["⭐", "💜", "✨"], 14); buzz(); toast(done ? "Rating updated ✓" : "Thanks for the review ✓");
    } catch (e) { if (alive.current) setError((e as { message?: string }).message || "Couldn’t save your review. Check your connection and retry."); }
    finally { sending.current = false; if (alive.current) setBusy(false); }
  }
  if (!loaded) return <div className="rate-box">{error ? <p role="alert">{error} <button type="button" className="linkish" onClick={() => setRevision(v => v+1)}>Retry</button></p> : <p role="status">Loading your review…</p>}</div>;
  // already rated: show it right here; tap a star (or Edit) to change it, no need to open the plan page
  if (done && !editing) return (
    <div className="rate-done">
      <span>Your rating</span>
      <div className="rate-stars sm" role="radiogroup" aria-label={`Your rating: ${done} of 5. Tap to change`}>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={done === n} aria-label={`Change to ${n} star${n > 1 ? "s" : ""}`} className={done >= n ? "on" : ""} onClick={() => { setStars(n); setEditing(true); }}>★</button>)}
      </div>
      {text.trim() && <p className="rate-review-quote">“{text.trim()}”</p>}
      <button type="button" className="linkish" onClick={() => { setStars(done); setEditing(true); }}>Edit</button>
    </div>
  );
  return (
    <div className="rate-box">
      <b>{done ? "Update your rating" : hostAssigned ? "How was your host?" : "How was this meetup?"}</b>
      <div className="rate-stars" role="radiogroup" aria-label="Rating out of 5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <motion.button key={n} type="button" role="radio" disabled={busy} aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
            className={(hover || stars) >= n ? "on" : ""} whileTap={{ scale: 1.4, rotate: 15 }} onMouseEnter={() => setHover(n)} onClick={() => { setStars(n); buzz(8); }}>★</motion.button>
        ))}
      </div>
      {stars > 0 && <div className="rv-tags" role="group" aria-label={hostAssigned ? "What did your host do well?" : "What went well?"}>{REVIEW_TAGS.map(([k, l]) => (
        <button key={k} type="button" disabled={busy} aria-pressed={tags.includes(k)} className={tags.includes(k) ? "on" : ""} onClick={() => setTags((t) => t.includes(k) ? t.filter((x) => x !== k) : [...t, k])}>{l}</button>
      ))}</div>}
      {stars > 0 && <textarea rows={2} maxLength={600} disabled={busy} aria-label="Your review" placeholder="Anything to share? (optional)" value={text} onChange={(e) => setText(e.target.value)} />}
      {error && <p className="form-msg err" role="alert">{error}</p>}
      {stars > 0 && <div className="rate-foot">
        {done && <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => { setStars(savedReview.current.stars); setText(savedReview.current.text); setTags(savedReview.current.tags); setError(""); setEditing(false); }}>Cancel</button>}
        <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={send}>{busy ? "Saving…" : done ? "Save rating" : "Send review"}</button>
      </div>}
    </div>
  );
}

