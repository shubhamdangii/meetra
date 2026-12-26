"use client";
import { ManualSeatPayment } from "../ManualSeatPayment";
import { BOLLYTECH_REF } from "@/lib/booking-cancellation";
// Seat requests: every plan's requests, filtered by event, host, date, status and profile score.
// The assigned host or admin can approve or decline. The waiting list moves by itself, first in first out (database queue),
// and requests still open at the booking cutoff expire: they get their own section and can't be changed.
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { hasDoorPass } from "../plans";
import { type MeetEvent, addressDropAt, endsAt, eventUrl, hostNames, hostTba, relDay, startsAt } from "@/lib/events";
import { Empty, Modal, Pager, cityName, fmtDT, useServerPage, serverPage, useRpc } from "./shared";
import { rupees } from "@/lib/razorpay";
import { CONFIG } from "@/lib/config";
import { whatsappDraftLink } from "@/lib/whatsapp-draft";
import { canApproveSeat, declineReasons, seatReviewMessage, type SeatReviewAvailability } from "@/lib/seatReview";
import { readSeatIcebreaker } from "@/lib/seatIcebreakers";
import { useEventLocation } from "@/lib/eventMedia";

type R = {
  request_id: number; plan_ref: string; plan_date: string; city_slug: string; display_name: string; full_name: string | null; avatar_url: string | null;
  phone: string | null; instagram_url: string | null; linkedin_url: string | null; occupation: string | null; profile_score: number;
  is_complimentary?: boolean; phone_verified: boolean; email_verified: boolean; status: string; party_size: number; icebreaker: string | null; requested_at: string; decided_at: string | null; paid_amount: number | null; paid_at: string | null; refund_status: string | null; expired?: boolean; line_no?: number; needs_manual_payment?: boolean; manual_reported_at?: string | null; bollytech_refund_review?: boolean; bollytech_tier_closed?: boolean;
};
function guestWhatsAppNumber(phone: string | null) {
  const compact = phone?.replace(/[\s()-]/g, "") ?? "";
  return /^(?:\+?91|0)?([6-9]\d{9})$/.exec(compact)?.[1] ?? null;
}

const whatsappDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long" });
const whatsappDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const whatsappTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

function BookingWhatsApp({ request, event, onPaid, onRefunded, onReviewChanged }: { request: R; event: MeetEvent | undefined; onPaid?: () => void; onRefunded?: () => void; onReviewChanged?: () => void }) {
  const { client } = useAuth();
  const [includeExactVenue, setIncludeExactVenue] = useState(false);
  const phone = guestWhatsAppNumber(request.phone);
  const available = hasDoorPass(event, request) && !["pending", "failed"].includes(request.refund_status ?? "");
  const loc = useEventLocation(client, event?.id ?? null, !!phone && available && request.status === "approved" && !request.expired);
  if (request.is_complimentary) return <p className="adm-note">{request.status === "pending" ? "Creator request · Approve to release the free entry pass. No payment needed." : "Complimentary creator pass · No payment or refund due."}</p>;
  if (request.plan_ref===BOLLYTECH_REF && (request.status==="cancelled" || request.bollytech_refund_review || request.bollytech_tier_closed)) return <ManualSeatPayment key={request.request_id} id={request.request_id} admin={{phone:phone ? `91${phone}` : null,title:event?.title??"BollyTech"}} onRefunded={onRefunded} onReviewChanged={onReviewChanged} closedOnly/>;
  if (event && request.paid_at && ["pending","failed"].includes(request.refund_status ?? "")) return <ManualSeatPayment key={request.request_id} id={request.request_id} admin={{phone:phone ? `91${phone}` : null,title:event.title}} onRefunded={onRefunded} onReviewChanged={onReviewChanged} />;
  if (!event || request.expired || request.status !== "approved") return null;
  const start = startsAt(event), end = endsAt(event);
  const now = Date.now();
  if (end.getTime() <= now) return null;

  const title = oneLine(event.title);
  const releaseAt = addressDropAt(event).getTime();
  const area = [event.area, cityName(event.city)].filter(Boolean).join(", ");
  const plans = new URL("/saved/", CONFIG.siteUrl).href;
  const venue = loc?.allowed && (loc.address?.trim() || loc.maps_url?.trim()) ? loc : null;
  const savedMaps = venue?.maps_url?.trim();
  const shortMaps = savedMaps?.replace(/^(https:\/\/maps\.app\.goo\.gl\/[\w-]+)\?g_st=[\w-]+$/, "$1");
  const link = (message: string) => whatsappDraftLink(message, `91${phone}`);

  function approvalMessage(sendAt: number) {
    const exact = sendAt >= releaseAt || includeExactVenue ? venue : null;
    const date = whatsappDate.format(start);
    const startLabel = whatsappTime.format(start).toUpperCase();
    const endLabel = whatsappTime.format(end).toUpperCase();
    const endDate = whatsappDay.format(start) === whatsappDay.format(end) ? "" : `${whatsappDate.format(end)} | `;
    const tomorrow = whatsappDay.format(start) === whatsappDay.format(sendAt + 86400000);
    return [
      "Hey! 💚 Team Minglos here.",
      `Get ready for ${title}! 🎶`,
      `🎟️ Your Plans & Passes:\n${plans}`,
      `📅 ${date} | ${startLabel} – ${endDate}${endLabel} IST\n📍 ${oneLine(exact?.address?.trim() || area)}`,
      exact && shortMaps ? `🗺️ Google Maps:\n${shortMaps}` : null,
      tomorrow ? "See you tomorrow! ✨" : "See you there! ✨",
    ].filter(Boolean).join("\n\n");
  }

  function reminderMessage(sendAt: number) {
    const remaining = start.getTime() - sendAt;
    const hours = Math.round(remaining / 3600000);
    const timing = remaining <= 0 ? `${title} has started!`
      : remaining < 3600000 ? `Less than 1 hour to go for ${title}!`
      : `${hours} ${hours === 1 ? "hour" : "hours"} to go for ${title}!`;
    return `Hey! Quick Minglos reminder 💚 ${timing}\nHope you can make it. See you there! ✨`;
  }

  if(event.price > 0 && event.priceType !== "free" && !request.paid_at) return <ManualSeatPayment key={request.request_id} id={request.request_id} admin={{phone:phone ? `91${phone}` : null,title}} onConfirmed={onPaid} />;
  return <section className="seat-v3-detail-section">
    <h3>Guest WhatsApp</h3>
    {!available ? <p className="muted">WhatsApp drafts are available once the guest has a confirmed pass.</p>
      : !phone ? <p className="muted">No valid WhatsApp number on this booking.</p>
      : <>
        <p>Opens a draft in WhatsApp. Review the recipient and tap Send.</p>
        {venue && now < releaseAt && <label>
          <input type="checkbox" checked={includeExactVenue} onChange={e => setIncludeExactVenue(e.target.checked)} /> Include the exact venue in this approval draft
        </label>}
        {loc !== undefined && (!venue?.address?.trim() || !savedMaps) &&
          <p className="muted">Add the full venue address and a short Google Maps link in Edit event.</p>}
        <div className="rq-acts" style={{ flexWrap: "wrap" }}>
          <a className="btn btn-ink btn-sm" href={link(approvalMessage(now))} target="_blank" rel="noopener noreferrer"
            onClick={e => { e.currentTarget.href = link(approvalMessage(Date.now())); }}>Send approval on WhatsApp</a>
          <a className="btn btn-white btn-sm" href={link(reminderMessage(now))} target="_blank" rel="noopener noreferrer"
            onClick={e => {
              const sendAt = Date.now();
              if (sendAt >= end.getTime()) { e.preventDefault(); return; }
              e.currentTarget.href = link(reminderMessage(sendAt));
            }}>Send reminder on WhatsApp</a>
        </div>
      </>}
  </section>;
}

const EMAIL_STATES = {
  pending: "Queued", sending: "Sending", sent: "Sent", skipped: "Skipped",
  failed: "Failed", uncertain: "Delivery uncertain",
} as const;
const EMAIL_KINDS = {
  requested: "Request received", waitlisted: "Waitlist", payment_pending: "Payment required",
  confirmed: "Seat confirmed", declined: "Declined", cancelled: "Cancelled",
  payment_review: "Payment proof received", payment_action: "Payment needs review", payment_reminder: "Payment reminder",
  refund_recorded: "Refund recorded", event_changed: "Event updated", event_cancelled: "Event cancelled",
} as const;
type EmailStatus = {
  request_id: number; kind: keyof typeof EMAIL_KINDS;
  state: keyof typeof EMAIL_STATES; state_changed_at: string | null;
};

const DATES = [["upcoming", "Upcoming"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "Next 7 days"], ["past", "Past"], ["all", "Any date"], ["pick", "Pick a date…"]] as const;
const STATUS = [["", "Any status"], ["pending", "Waiting for you"], ["payment_due", "Awaiting payment"], ["bollytech_refunds","BollyTech refunds"], ["approved", "Approved / held"], ["waitlisted", "Waiting list"], ["attended", "Checked in"], ["declined", "Declined"], ["cancelled", "Cancelled"], ["expired", "Expired"]] as const;
const SCORES = [["", "Any score"], ["80", "80 and up"], ["60", "60 and up"], ["40", "40 and up"]] as const;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type DashboardRequestScope = {
  kind: "Seat requests" | "To review" | "Waiting list" | "Confirmed seats";
  city: string;
  from: string;
  to: string;
};

export function SeatRequests({ cities, dashboardScope, clearScope, onCapacity, initialEvent }: {
  cities: string[] | null;
  dashboardScope?: DashboardRequestScope;
  clearScope: () => void;
  onCapacity?: (ref: string) => void;
  initialEvent?: string;
}) {   // null = main admin: every city
  const auth = useAuth(); const { adminById: byId, adminAll, today, confirm, toast } = useApp();
  const actionLock = useRef(false);
  const [updating, setUpdating] = useState(false);
  const [event, setEvent] = useState(initialEvent ?? ""); const [host, setHost] = useState(""); const [date, setDate] = useState<(typeof DATES)[number][0]>(initialEvent ? "all" : "upcoming");
  const [q, setQ] = useState(""); const [showFilters, setShowFilters] = useState(false);
  const [day, setDay] = useState(""); const [status, setStatus] = useState("pending");
  const [declining,setDeclining]=useState(false);
  const [reason,setReason]=useState("");
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [approvedDraft, setApprovedDraft] = useState<R | null>(null);
  const reviewTrigger = useRef<HTMLButtonElement | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement | null>(null);
  const listHead = useRef<HTMLDivElement | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null); const [minScore, setMinScore] = useState("");

  const evOf = useCallback((r: R): MeetEvent | undefined => byId(r.plan_ref), [byId]);
  const hostOf = useCallback((r: R) => { const e = evOf(r); return e ? hostNames(e) : "-"; }, [evOf]);
  const t0 = ymd(today), t1 = ymd(new Date(today.getTime() + 864e5)), t7 = ymd(new Date(today.getTime() + 7 * 864e5));
  const from = dashboardScope?.from ?? (date === "upcoming" || date === "today" || date === "week" ? t0 : date === "tomorrow" ? t1 : date === "pick" ? day || null : null);
  const to = dashboardScope?.to ?? (date === "today" ? t0 : date === "tomorrow" ? t1 : date === "week" ? t7 : date === "past" ? ymd(new Date(today.getTime()-864e5)) : date === "pick" ? day || null : null);
  const statusFilter = dashboardScope ? ({ "Seat requests": "noncancelled", "To review": "pending", "Waiting list": "waitlisted", "Confirmed seats": "confirmed_seats" } as const)[dashboardScope.kind] : status;
  const hostRefs = host ? adminAll.filter(e => hostNames(e) === host).map(e => e.id) : null;
  const search = q.trim().toLowerCase().replace(/^#/, "");
  const queryRefs = search ? adminAll.filter(e => [e.title, cityName(e.city)].join(" ").toLowerCase().includes(search)).map(e => e.id) : null;
  const args = { p_from: from, p_to: to, p_city: dashboardScope?.city || null, p_host_refs: hostRefs, p_event: initialEvent || event || null,
    p_status: statusFilter, p_score: minScore ? Number(minScore) : null, p_query: search, p_query_refs: queryRefs };
  const key = JSON.stringify(args);
  const paging = useServerPage(key), expiredPaging = useServerPage(key);
  type Result = { items: R[]; expired_items: R[]; total: number; expired_total: number; requested_seats: number; confirmed_seats: number; counts: Record<string,number>; all_count: number; events: { ref: string; d: string; n: number }[] };
  const requestQuery = useRpc<Result>("admin_seat_requests_page", { ...args, p_page: paging.page, p_expired_page: expiredPaging.page });
  const rows = requestQuery.data;
  const load = requestQuery.reload;
  useEffect(() => { const timer = setInterval(() => { if (!actionLock.current && !document.hidden) void load(); }, 15000); return () => clearInterval(timer); }, [load]);
  const list = rows?.items ?? [], expired = rows?.expired_items ?? [];
  const total = rows?.total ?? 0, expiredTotal = rows?.expired_total ?? 0;
  const pg = serverPage(list, total, paging), expiredPg = serverPage(expired, expiredTotal, expiredPaging);
  useEffect(() => { if (rows && paging.page > pg.pages) paging.setPage(pg.pages); if (rows && expiredPaging.page > expiredPg.pages) expiredPaging.setPage(expiredPg.pages); }, [rows, paging.page, expiredPaging.page, pg.pages, expiredPg.pages]);
  const events = (rows?.events ?? []).map(x => { const e = byId(x.ref); return { ...x, label: e ? `${relDay(e.date, today)} · ${e.title}` : x.ref }; });
  const hosts = [...new Set(adminAll.filter(e => !cities || cities.includes(e.city)).map(hostNames))].sort();
  const sel = event ? byId(event) : undefined;
  const count = (s: string) => s ? rows?.counts[s] ?? 0 : rows?.all_count ?? 0;
  const listedReview = reviewId == null ? undefined : [...list, ...expired].find(r => r.request_id === reviewId);
  const review = approvedDraft?.request_id === reviewId && (!listedReview || listedReview.status === "pending")
    ? approvedDraft : listedReview;

  const [about, setAbout] = useState<Map<number, { three_words: string[]; prompt_a: string | null }>>(new Map());
  useEffect(() => {
    setAbout(new Map());
    if (!auth.client || reviewId == null) return;
    let active = true;
    const client = auth.client;
    void (async () => {
      const pr = await client.from("plan_requests").select("id,user_id").eq("id", reviewId);
      const uids = [...new Set(((pr.data ?? []) as { id: number; user_id: string }[]).map(x => x.user_id))];
      const us = uids.length ? await client.from("users").select("id,three_words,prompt_a").in("id", uids) : { data: [] };
      const byU = new Map(((us.data ?? []) as { id: string; three_words: string[]; prompt_a: string | null }[]).map(u => [u.id, u]));
      if (active) setAbout(new Map(((pr.data ?? []) as { id: number; user_id: string }[]).flatMap(x => { const u = byU.get(x.user_id); return u ? [[x.id, u] as const] : []; })));
    })().catch(() => {});
    return () => { active = false; };
  }, [auth.client, reviewId]);

  const emailIds = [...new Set([...pg.items, ...expiredPg.items, ...(review ? [review] : [])].map(r => r.request_id))];
  const emailQuery = useRpc<EmailStatus[]>("admin_booking_email_status", { p_request_ids: emailIds }, emailIds.length > 0);
  const refreshEmail = emailQuery.reload;
  useEffect(() => {
    if (!emailIds.length) return;
    const refreshVisible = () => { if (document.visibilityState === "visible") refreshEmail(); };
    const timer = window.setInterval(refreshVisible, 30000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [refreshEmail, emailIds.length]);
  const emailByRequest = new Map((emailQuery.data ?? []).map(email => [email.request_id, email]));
  const reviewEmail = review ? emailByRequest.get(review.request_id) : undefined;
  const emailLabel = (id: number) => {
    const email = emailByRequest.get(id);
    return email ? EMAIL_STATES[email.state] : emailQuery.error ? "Unavailable" : emailQuery.loading ? "Loading…" : "No record";
  };
  const capacity = useRpc<SeatReviewAvailability[]>("seat_review_availability", { p_ref: review?.plan_ref }, !!review);
  const availability = capacity.data?.[0];
  const reviewEvent = review ? evOf(review) : undefined;
  const approvalBlock = reviewEvent?.key.startsWith("x") ? hostTba(reviewEvent) ? "Assign a verified host before approving requests." : reviewEvent.verified === false ? "Confirm the event’s venue and meeting point, and verify the host before approving requests." : null : null;
  const refreshCapacity=capacity.reload;
  useEffect(()=>{if(!reviewId)return; const timer=setInterval(()=>{if(!actionLock.current&&!document.hidden)void refreshCapacity();},15000);return()=>clearInterval(timer);},[reviewId,refreshCapacity]);
  const openReview = (r: R, trigger: HTMLButtonElement) => { reviewTrigger.current = trigger; setApprovedDraft(null); setFeedback(null); setDeclining(false);setReason("");setReviewId(r.request_id); };
  const closeReview = () => { if (actionLock.current) return; setApprovedDraft(null); setReviewId(null); requestAnimationFrame(() => { if (reviewTrigger.current?.isConnected) reviewTrigger.current.focus(); else listHead.current?.focus(); }); };
  useEffect(() => {
    if (reviewId == null) return;
    const timer = window.setTimeout(() => reviewHeading.current?.focus(), 80);
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || document.querySelector(".cfm[role=alertdialog]")) return;
      const modal = reviewHeading.current?.closest<HTMLElement>(".adm-modal");
      if (!modal) return;
      const focusable = Array.from(modal.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')).filter(el => el.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1], active = document.activeElement;
      if (!modal.contains(active) || (e.shiftKey && (active === first || active === reviewHeading.current)) || (!e.shiftKey && active === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    document.addEventListener("keydown", trap);
    return () => { window.clearTimeout(timer); document.removeEventListener("keydown", trap); };
  }, [reviewId]);
  useEffect(() => { if (reviewId != null && rows && !review && !requestQuery.loading) setReviewId(null); }, [reviewId, rows, review, requestQuery.loading]);
  const payment = (r: R) => {
    const e = evOf(r); const free = e && (e.priceType === "free" || e.price === 0);
    return r.is_complimentary ? ["ok", "Complimentary"] : r.bollytech_tier_closed ? (r.bollytech_refund_review ? ["ref","Payment review"] : r.refund_status==="refunded" ? ["ref","Refunded"] : ["no","Closed · see review"]) : r.paid_at ? (r.refund_status === "refunded" ? ["ref", "Refunded"] : r.refund_status === "pending" ? ["ref", "Refunding"] : r.refund_status === "failed" ? ["bad", "Refund failed"] : ["ok", `Paid ${rupees(r.paid_amount)}`]) : free ? ["ok", "Free"] : r.status==="approved" ? ["no",r.manual_reported_at ? "Payment reported" : "Awaiting payment"] : r.bollytech_refund_review ? ["ref","Review cancelled payment"] : ["no", "Not paid"];
  };
  const statusLabel = (r: R) => r.bollytech_tier_closed ? "Closed" : r.expired ? "Expired" : r.status === "waitlisted" ? `Waitlist #${r.line_no ?? "?"}` : r.status === "pending" ? "Pending" : r.status === "attended" ? "Checked in" : r.status==="approved" && !r.paid_at && !r.is_complimentary && evOf(r)?.priceType!=="free" && (evOf(r)?.price??0)>0 ? "Seat held" : r.status==="approved" ? "Confirmed" : r.status.charAt(0).toUpperCase() + r.status.slice(1);
  const eventTitle = (r: R) => evOf(r)?.title.split(" · ")[0] || r.plan_ref;
  const eventInfo = (r: R) => { const e = evOf(r); return `${e ? `${relDay(e.date, today)} · ${e.time}` : r.plan_date} · ${cityName(r.city_slug)}`; };
  const avatar = (r: R) => r.avatar_url ? <img className="rq-av" src={r.avatar_url} alt="" /> : <span className="rq-av ph" aria-hidden="true">{(r.display_name || "?")[0]}</span>;
  const chip = (r: R) => <span className={`rq-st ${r.expired ? "expired" : r.status}`}>{statusLabel(r)}</span>;
  const payChip = (r: R) => { const [tone, label] = payment(r); return <span className={`pay-chip ${tone}`}>{label}</span>; };
  const clear = () => { setEvent(initialEvent ?? ""); setHost(""); setDate(initialEvent ? "all" : "upcoming"); setDay(""); setStatus("pending"); setMinScore(""); setQ(""); };

  const confirmedSeats = rows?.confirmed_seats ?? 0;
  const shown = total + expiredTotal;
  const requestedSeats = rows?.requested_seats ?? 0;

  async function setTo(r: R, s: "approved" | "declined" | "keep") {
    if (r.plan_ref===BOLLYTECH_REF && r.status==="declined") return;
    if (actionLock.current || !auth.client || (s==="approved"&&!canApproveSeat(r.status,r.party_size,availability)) || (s==="declined"&&!reason)) return;
    actionLock.current = true; setUpdating(true); setFeedback(null);
    const notify = (text: string, error = false) => { setFeedback({ text, error }); };
    try {
      if (s === "approved") {
        const event = evOf(r);
        if (event?.key.startsWith("x") && hostTba(event)) return notify("Assign a verified host before confirming this seat.", true);
        if (event?.key.startsWith("x") && event.verified === false) return notify("Confirm the host and meeting details before approving this request.", true);
      }
      if (s==="declined" && !(await confirm({title:`Decline ${r.full_name || r.display_name}?`,body:"They get a 'Not this time' notification for this plan.",danger:true,ok:"Decline"}))) return;
      const {data,error}=await auth.client.rpc("review_event_seat_request", {p_id:r.request_id,p_ref:r.plan_ref,p_expected_status:r.status,p_party_size:r.party_size,p_decision:s,p_reason:s==="declined"?reason:null}).single<{outcome:string;available_seats:number|null}>();
      if(error)return notify("Couldn't update: "+error.message,true);
      if (data?.outcome === "approved") setApprovedDraft({ ...r, status: "approved" });
      else if (data?.outcome === "declined") setApprovedDraft(null);
      notify(seatReviewMessage(data?.outcome), !["approved","declined","waitlisted","kept"].includes(data?.outcome??""));
      setDeclining(false);setReason("");
    } catch { notify("Couldn’t confirm the change. Refresh the request status before retrying.", true); }
    finally { actionLock.current = false; setUpdating(false); void load();void refreshCapacity();window.dispatchEvent(new Event("city-operations-changed")); }
  }

  async function remindHost(r:R) {
    if(actionLock.current || !auth.client)return;
    actionLock.current=true;setUpdating(true);setFeedback(null);
    try {
      const {data,error}=await auth.client.rpc("admin_remind_seat_host",{p_ref:r.plan_ref});
      const labels:Record<string,string>={sent:"Host notified ✓",cooldown:"A reminder was already sent in the last 30 minutes.",no_host:"No active host is assigned.",no_pending:"No outstanding requests.",unavailable:"Event is no longer available for review."};
      setFeedback({text:error?error.message:labels[String(data)]??"Could not confirm reminder.",error:!!error||data!=="sent"});
    }catch{setFeedback({text:"Could not confirm reminder. Please refresh.",error:true});}
    finally{actionLock.current=false;setUpdating(false);load();}
  }

  const reviewIcebreaker = review?.icebreaker ? readSeatIcebreaker(review.icebreaker) : null;

  return (
    <motion.section className="ops-seat seat-v3" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {dashboardScope && <p className="ev-focus">
        <strong>{dashboardScope.kind}</strong> · {dashboardScope.city ? cityName(dashboardScope.city) : "All cities"} · {dashboardScope.from}{dashboardScope.from !== dashboardScope.to && ` to ${dashboardScope.to}`} · <button type="button" className="adm-link" onClick={clearScope}>Clear dashboard filters</button>
      </p>}
      {!dashboardScope && <>
        <div className="seat-v3-toolbar">
          <div className="ops-search"><input className="adm-search" aria-label="Search seat requests" placeholder="Search guest or event" value={q} onChange={e => setQ(e.target.value)} /><button type="button" className="btn btn-white btn-sm" aria-expanded={showFilters} onClick={() => setShowFilters(v => !v)}>Filters {showFilters ? "↑" : "↓"}</button></div>
          <div className="seat-v3-status" role="group" aria-label="Request status">{([["pending","Pending"],["payment_due","Awaiting payment"],["bollytech_refunds","Refund review"],["approved","Approved"],["waitlisted","Waitlist"],["","All"]] as const).map(([key,label]) => <button type="button" key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>{label} <span>{rows ? count(key) : "…"}</span></button>)}</div>
          <div className="ops-filter-summary"><span>{DATES.find(([k]) => k === date)?.[1]}{!["pending","payment_due","bollytech_refunds","approved","waitlisted",""].includes(status) ? " · " + STATUS.find(([k]) => k === status)?.[1] : ""}{event ? " · " + (events.find(x => x.ref === event)?.label ?? "Event selected") : ""}{host ? " · " + host : ""}{minScore ? " · Score " + minScore + "+" : ""}</span><button type="button" className="adm-link" onClick={clear}>Reset filters</button></div>
        </div>
      </>}
      {!dashboardScope && <div className="sr-filters" hidden={!showFilters}>
        {!initialEvent && <label><span>Event</span><select className="select" value={event} onChange={(e) => setEvent(e.target.value)}>
          <option value="">All events ({events.length})</option>
          {events.map((e) => <option key={e.ref} value={e.ref}>{e.label} ({e.n})</option>)}</select></label>}
        <label><span>Host</span><select className="select" value={host} onChange={(e) => setHost(e.target.value)}>
          <option value="">All hosts</option>{hosts.map((h) => <option key={h} value={h}>{h}</option>)}</select></label>
        <label><span>Date</span><select className="select" value={date} onChange={(e) => setDate(e.target.value as typeof date)}>
          {DATES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {date === "pick" && <label><span>Day</span><input type="date" className="select" value={day} onChange={(e) => setDay(e.target.value)} /></label>}
        <label><span>Status</span><select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span>Priority score</span><select className="select" value={minScore} onChange={(e) => setMinScore(e.target.value)}>
          {SCORES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>}
      <div className="sr-bar ops-listhead seat-v3-listhead" ref={listHead} tabIndex={-1}>
        {rows && <span className="sr-sum">{dashboardScope
          ? <><b>{shown}</b> {shown === 1 ? "request" : "requests"} · <b>{requestedSeats}</b> {requestedSeats === 1 ? "seat" : "seats"}</>
          : <><b>{total}</b> {status === "pending" ? "pending" : "matching"} requests{status === "pending" ? " · Oldest first" : ` · ${confirmedSeats} confirmed seats`}{expiredTotal ? ` · ${expiredTotal} expired` : ""}</>}</span>}
        {sel && <Link className="btn btn-white btn-sm" href={eventUrl(sel)}>Plan page</Link>}
        <button className="btn btn-white btn-sm" onClick={load} disabled={requestQuery.loading} aria-label="Refresh">↻ Refresh</button>
      </div>
      {!review && feedback && <p className={"seat-v3-feedback " + (feedback.error ? "error" : "")} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {requestQuery.error ? <p role="alert">Couldn’t load seat requests. <button type="button" onClick={load}>Retry</button></p> : !rows ? <div className="skeleton" style={{ minHeight: 160 }} /> : !total ? <Empty>No seat requests match these filters.</Empty> : (
        <div className="seat-v3-list" role="list" aria-label="Seat requests">
          <div className="seat-v3-columns" aria-hidden="true"><span>Guest</span><span>Event</span><span>Score</span><span>Payment</span><span>Status</span><span>Action</span></div>
          {pg.items.map(r => <div key={r.request_id} role="listitem"><button type="button" className={`seat-v3-row s-${r.expired ? "expired" : r.status}`} aria-label={`${!r.bollytech_tier_closed && (r.status === "pending" || r.status === "waitlisted") ? "Review" : "View"} request for ${r.full_name || r.display_name}, ${eventTitle(r)}, ${statusLabel(r)}, email ${emailLabel(r.request_id)}`} onClick={e => openReview(r, e.currentTarget)}>
            <span className="seat-v3-person">{avatar(r)}<span className="rq-id"><b>{r.full_name || r.display_name}</b><small>#{r.request_id} · {r.party_size} {r.party_size === 1 ? "seat" : "seats"}</small></span></span>
            <span className="seat-v3-event"><b>{eventTitle(r)}</b><small>{eventInfo(r)}</small></span>
            <span className="seat-v3-score"><span className="seat-v3-mobile-label">Score </span><span className="score-pill">{r.profile_score}</span></span>
            <span className="seat-v3-pay">{payChip(r)}</span>
            <span className="seat-v3-state">{chip(r)}<small className="muted" style={{ display: "block" }}>Email · {emailLabel(r.request_id)}{emailByRequest.get(r.request_id)?.state_changed_at && ` · ${fmtDT(emailByRequest.get(r.request_id)?.state_changed_at)}`}</small></span>
            <span className="seat-v3-review"><span>{r.status === "pending" || r.status === "waitlisted" ? "Review" : r.status==="approved" && !r.paid_at && !r.is_complimentary && (evOf(r)?.price??0)>0 && evOf(r)?.priceType!=="free" ? "Payment" : "Details"}</span> <span aria-hidden="true">›</span></span>
          </button></div>)}
        </div>
      )}
      <Pager pg={pg} />
      {expiredTotal > 0 && <details className="sr-expired">
        <summary>⌛ Expired requests ({expiredTotal}) <small>not answered before bookings closed; the member was told</small></summary>
        <ul>{expiredPg.items.map((r) => { const e = evOf(r); return <li key={r.request_id}><b>{r.full_name || r.display_name}</b> · {e ? e.title.split(" · ")[0] : r.plan_ref} · {r.plan_date} · requested {fmtDT(r.requested_at)} · email {emailLabel(r.request_id)}</li>; })}</ul><Pager pg={expiredPg} />
      </details>}
      <Modal open={!!review} onClose={closeReview} title="Request details">
        {review && <div className="seat-v3-detail">
          <div className="seat-v3-detail-scroll">
            <div className="seat-v3-detail-person">{avatar(review)}<div><h2 tabIndex={-1} ref={reviewHeading}>{review.full_name || review.display_name}</h2><small>Request #{review.request_id} · {review.party_size} {review.party_size === 1 ? "seat" : "seats"}</small></div>{chip(review)}</div>
            <section className="seat-v3-detail-section"><h3>Event</h3><b>{eventTitle(review)}</b><p>{eventInfo(review)} · {hostOf(review)}</p><p className="seat-capacity">Capacity: <b>{availability?.capacity??"—"}</b> seats · <b>{availability?.available_seats??"—"}</b> available {capacity.error && <button type="button" className="adm-link" onClick={capacity.reload}>Retry availability</button>}</p>{availability&&!availability.review_open&&<p>Booking review is closed.</p>}{review.status==="waitlisted"&&<p>Waiting for enough seats and earlier requests. No action needed.</p>}{availability?.review_open&&onCapacity&&<button type="button" className="adm-link" disabled={updating} onClick={()=>onCapacity(review.plan_ref)}>Manage event capacity ↗</button>}{evOf(review) && <Link className="adm-link" href={eventUrl(evOf(review)!)}>View event ↗</Link>}</section>
            <section className="seat-v3-detail-section"><h3>Booking details</h3><dl className="seat-v3-detail-facts">
              <div><dt>Requested</dt><dd>{fmtDT(review.requested_at)}</dd></div>
              <div><dt>Profile score</dt><dd><span className="score-pill">{review.profile_score}</span> / 100</dd></div>
              <div><dt>Verification</dt><dd>{CONFIG.mobileVerification ? (review.phone_verified ? "WhatsApp ✓ · " : "WhatsApp ✕ · ") : ""}{review.email_verified ? "Email ✓" : "Email ✕"}</dd></div>
              <div><dt>Payment</dt><dd>{payChip(review)}</dd></div>
              {review.paid_at && <div><dt>Paid at</dt><dd>{fmtDT(review.paid_at)}</dd></div>}
              {review.decided_at && <div><dt>Decided at</dt><dd>{fmtDT(review.decided_at)}</dd></div>}
            </dl></section>
            <BookingWhatsApp key={review.request_id} request={review} event={evOf(review)} onPaid={()=>{toast("Payment verified · Seat confirmed");setApprovedDraft(null);setReviewId(null);setStatus("payment_due");void load();window.dispatchEvent(new Event("city-operations-changed"));}} onRefunded={()=>{toast("Actual refund recorded");void load();}} onReviewChanged={()=>{void load();}} />
            <section className="seat-v3-detail-section"><h3>Booking email</h3>
              <p>{emailLabel(review.request_id)}{reviewEmail && ` · ${EMAIL_KINDS[reviewEmail.kind]}`}</p>
              {reviewEmail && <p className="muted">{reviewEmail.state_changed_at
                ? fmtDT(reviewEmail.state_changed_at) : "Status time wasn’t recorded."}</p>}
              {reviewEmail?.state === "sent" && <p className="muted">Gmail accepted the email. Inbox placement is unknown.</p>}
              {emailQuery.error && <button type="button" className="adm-link" onClick={refreshEmail}>Retry email status</button>}
            </section>
            <section className="seat-v3-detail-section"><h3>Guest profile</h3><p>{review.occupation || "No occupation added"}</p>
              {!!about.get(review.request_id)?.three_words?.length && <div className="rq-words">{about.get(review.request_id)!.three_words.map((w,i) => <span key={i}>{w}</span>)}</div>}
              {reviewIcebreaker?.question && <p><b>{reviewIcebreaker.question}</b></p>}
              {(reviewIcebreaker?.answer || about.get(review.request_id)?.prompt_a) && <p className="seat-v3-quote">“{reviewIcebreaker?.answer || about.get(review.request_id)?.prompt_a}”</p>}
              <div className="rq-contact">{review.phone ? <a href={`https://wa.me/${review.phone.replace("+", "")}`} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a> : <span className="muted">No phone</span>}{review.instagram_url && <a href={review.instagram_url} target="_blank" rel="noopener noreferrer">Instagram ↗</a>}{review.linkedin_url && <a href={review.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>}</div>
            </section>
          </div>
          <div className="seat-v3-detail-footer">
            {approvalBlock && !review.bollytech_tier_closed && review.status !== "approved" && !review.expired && <div className="seat-v3-feedback" role="status">{approvalBlock}{onCapacity && <button type="button" className="btn btn-white btn-sm" onClick={() => onCapacity(review.plan_ref)}>Open event · host & venue</button>}</div>}
            {feedback && <p className={"seat-v3-feedback " + (feedback.error ? "error" : "")} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
            {review.bollytech_tier_closed || (review.plan_ref===BOLLYTECH_REF && review.status==="declined") ? <p className="muted">Closed booking. If the guest rejoins, review the new booking separately.</p> : review.expired ? <p className="muted">Expired. No changes allowed.</p> : (availability?.review_open || review.status==="approved") && ["pending", "waitlisted", "approved", "declined"].includes(review.status) ? <>
              <div className="rq-acts">
              {["pending","waitlisted"].includes(review.status) && <button type="button" className="btn btn-white btn-sm" disabled={updating || requestQuery.loading} onClick={()=>remindHost(review)}>Notify host</button>}
              {review.status !== "declined" && <button type="button" className="no" disabled={updating || requestQuery.loading} onClick={()=>{setDeclining(true);setReason("");}}>Decline</button>}
              {review.status==="waitlisted" ? <button type="button" className="ok" disabled={updating||requestQuery.loading||capacity.loading} onClick={()=>setTo(review,"keep")}>Keep on waitlist</button> : review.status !== "approved" && <button type="button" className="ok" disabled={updating || requestQuery.loading || capacity.loading || !!approvalBlock || !canApproveSeat(review.status,review.party_size,availability)} onClick={() => setTo(review, "approved")}>Approve</button>}
              </div>{declining&&<div><label>Decline reason (internal)<select className="select" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Choose a reason</option>{declineReasons.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button className="btn btn-white btn-sm" disabled={updating||!reason} onClick={()=>setTo(review,"declined")}>Confirm decline</button> <button className="btn btn-white btn-sm" disabled={updating} onClick={()=>setDeclining(false)}>Cancel</button></div>}</> : <p className="muted">{capacity.loading?"Checking availability…":"No actions available for this request."}</p>}
            {updating && <p role="status" className="muted">Updating request…</p>}
          </div>
        </div>}
      </Modal>
    </motion.section>
  );
}


