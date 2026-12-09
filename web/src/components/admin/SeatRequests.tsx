"use client";
// Seat requests: every plan's requests, filtered by event, host, date, status and profile score.
// The admin only approves or declines. The waiting list moves by itself, first in first out (database queue),
// and requests still open when the event starts expire: they get their own section and can't be changed.
import { motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { type MeetEvent, eventUrl, hostNames, relDay } from "@/lib/events";
import { Empty, Modal, Pager, cityName, fmtDT, usePaged, useRpc } from "./shared";
import { rupees } from "@/lib/razorpay";
import { CONFIG } from "@/lib/config";
import { readSeatIcebreaker } from "@/lib/seatIcebreakers";

type R = {
  request_id: number; plan_ref: string; plan_date: string; city_slug: string; display_name: string; full_name: string | null; avatar_url: string | null;
  phone: string | null; instagram_url: string | null; linkedin_url: string | null; occupation: string | null; profile_score: number;
  phone_verified: boolean; email_verified: boolean; status: string; party_size: number; icebreaker: string | null; requested_at: string; decided_at: string | null; paid_amount: number | null; paid_at: string | null; refund_status: string | null; expired?: boolean;
};
const EMAIL_STATES = {
  pending: "Queued", sending: "Sending", sent: "Sent", skipped: "Skipped",
  failed: "Failed", uncertain: "Delivery uncertain",
} as const;
const EMAIL_KINDS = {
  requested: "Request received", waitlisted: "Waitlist", payment_pending: "Payment required",
  confirmed: "Seat confirmed", declined: "Declined", cancelled: "Cancelled",
} as const;
type EmailStatus = {
  request_id: number; kind: keyof typeof EMAIL_KINDS;
  state: keyof typeof EMAIL_STATES; state_changed_at: string | null;
};

const DATES = [["upcoming", "Upcoming"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "Next 7 days"], ["past", "Past"], ["all", "Any date"], ["pick", "Pick a date…"]] as const;
const STATUS = [["", "Any status"], ["pending", "Waiting for you"], ["approved", "Approved"], ["waitlisted", "Waiting list"], ["attended", "Checked in"], ["declined", "Declined"], ["cancelled", "Cancelled"], ["expired", "Expired"]] as const;
const SCORES = [["", "Any score"], ["80", "80 and up"], ["60", "60 and up"], ["40", "40 and up"]] as const;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type DashboardRequestScope = {
  kind: "Seat requests" | "To review" | "Waiting list" | "Confirmed seats";
  city: string;
  from: string;
  to: string;
};

export function SeatRequests({ cities, dashboardScope, clearScope }: {
  cities: string[] | null;
  dashboardScope?: DashboardRequestScope;
  clearScope: () => void;
}) {   // null = main admin: every city
  const auth = useAuth(); const { adminById: byId, today, confirm } = useApp();
  const requestQuery = useRpc<R[]>("admin_all_requests", { p_from: dashboardScope?.from ?? null, p_to: dashboardScope?.to ?? null });
  const rows = requestQuery.data;
  const load = requestQuery.reload;
  const actionLock = useRef(false);
  const [updating, setUpdating] = useState(false);
  const [event, setEvent] = useState(""); const [host, setHost] = useState(""); const [date, setDate] = useState<(typeof DATES)[number][0]>("upcoming");
  const [q, setQ] = useState(""); const [showFilters, setShowFilters] = useState(false);
  const [day, setDay] = useState(""); const [status, setStatus] = useState("pending");
  const [reviewId, setReviewId] = useState<number | null>(null);
  const reviewTrigger = useRef<HTMLButtonElement | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement | null>(null);
  const listHead = useRef<HTMLDivElement | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null); const [minScore, setMinScore] = useState("");

  const [about, setAbout] = useState<Map<number, { three_words: string[]; prompt_a: string | null }>>(new Map());


  const evOf = useCallback((r: R): MeetEvent | undefined => byId(r.plan_ref), [byId]);
  const hostOf = useCallback((r: R) => { const e = evOf(r); return e ? hostNames(e) : "-"; }, [evOf]);
  const t0 = ymd(today), t1 = ymd(new Date(today.getTime() + 864e5)), t7 = ymd(new Date(today.getTime() + 7 * 864e5));
  const inDate = useCallback((r: R) => {
    const d = r.plan_date;
    if (dashboardScope) return d >= dashboardScope.from && d <= dashboardScope.to && (!dashboardScope.city || r.city_slug === dashboardScope.city);
    switch (date) {
      case "upcoming": return d >= t0; case "today": return d === t0; case "tomorrow": return d === t1;
      case "week": return d >= t0 && d <= t7; case "past": return d < t0; case "pick": return !day || d === day; default: return true;
    }
  }, [date, day, t0, t1, t7, dashboardScope]);

  const scoped = useMemo(() => (rows ?? []).filter((r) => (!cities || cities.includes(r.city_slug)) && inDate(r) && (!host || hostOf(r) === host)), [rows, cities, inDate, host, hostOf]);
  const events = useMemo(() => {
    const m = new Map<string, { ref: string; label: string; n: number; d: string }>();
    scoped.forEach((r) => { const e = evOf(r); const x = m.get(r.plan_ref) ?? { ref: r.plan_ref, d: r.plan_date, n: 0, label: e ? `${relDay(e.date, today)} · ${e.title}` : r.plan_ref };
      if (r.status !== "cancelled") x.n++; m.set(r.plan_ref, x); });
    return [...m.values()].sort((a, b) => a.d.localeCompare(b.d));
  }, [scoped, evOf, today]);
  const hosts = useMemo(() => [...new Set((rows ?? []).filter((r) => !cities || cities.includes(r.city_slug)).map(hostOf))].filter((h) => h !== "-").sort(), [rows, cities, hostOf]);
  useEffect(() => { if (event && !events.some((e) => e.ref === event)) setEvent(""); }, [events, event]);
  // first come, first served: the oldest request on top, the same order the waiting list moves in
  const statusOk = (r: R) => {
    switch (dashboardScope?.kind) {
      case "Seat requests": return r.status !== "cancelled";
      case "To review": return r.status === "pending";
      case "Waiting list": return r.status === "waitlisted";
      case "Confirmed seats": return r.status === "approved" || r.status === "attended";
    }
    return !status || (status === "expired" ? !!r.expired : status === "declined" ? r.status === "declined" && !r.expired : r.status === status);
  };
  const matching = useMemo(() => scoped.filter((r) => (!event || r.plan_ref === event) && (!minScore || r.profile_score >= Number(minScore)) && (!q.trim() || [r.display_name, r.full_name, r.request_id, r.plan_ref, evOf(r)?.title, cityName(r.city_slug)].join(" ").toLowerCase().includes(q.trim().toLowerCase().replace(/^#/, "")))), [scoped, event, minScore, q, evOf]);
  const all = useMemo(() => matching.filter(statusOk)
    .sort((a, b) => a.requested_at.localeCompare(b.requested_at)), [matching, status, dashboardScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => (status === "expired" ? all : all.filter((r) => !r.expired)), [all, status]);
  const expired = useMemo(() => (status === "expired" ? [] : all.filter((r) => r.expired)), [all, status]);
  // place in the waiting list per event (1 = next to move up)
  const lineNo = useMemo(() => { const m = new Map<number, number>(); const n = new Map<string, number>();
    (rows ?? []).filter((r) => r.status === "waitlisted").sort((a, b) => a.requested_at.localeCompare(b.requested_at))
      .forEach((r) => { const k = (n.get(r.plan_ref) ?? 0) + 1; n.set(r.plan_ref, k); m.set(r.request_id, k); }); return m; }, [rows]);
  const pg = usePaged(list, 10); const expiredPg = usePaged(expired, 10);
  const sel = event ? byId(event) : undefined;
  const count = (s: string) => matching.filter((r) => !r.expired && (!s || r.status === s)).length;
  const review = reviewId == null ? undefined : scoped.find(r => r.request_id === reviewId);
  const emailIds = [...new Set([...pg.items, ...expiredPg.items, ...(review ? [review] : [])].map(r => r.request_id))];
  const aboutIdsKey = JSON.stringify([...emailIds].sort((a,b)=>a-b));
  useEffect(() => {
    setAbout(new Map());
    const ids = JSON.parse(aboutIdsKey) as number[];
    if (!auth.client || !ids.length) return;
    let active = true;
    const client = auth.client;
    void (async () => {
      const pr = await client.from("plan_requests").select("id,user_id").in("id", ids);
      const uids = [...new Set(((pr.data ?? []) as { id: number; user_id: string }[]).map(x => x.user_id))];
      const us = uids.length ? await client.from("users").select("id,three_words,prompt_a").in("id", uids) : { data: [] };
      const byU = new Map(((us.data ?? []) as { id: string; three_words: string[]; prompt_a: string | null }[]).map(u => [u.id, u]));
      if (active) setAbout(new Map(((pr.data ?? []) as { id: number; user_id: string }[]).flatMap(x => { const u = byU.get(x.user_id); return u ? [[x.id, u] as const] : []; })));
    })().catch(() => {});
    return () => { active = false; };
  }, [auth.client, auth.me?.id, aboutIdsKey]);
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
  const capacity = useRpc<{ plan_ref: string; approved_seats: number }[]>("plan_counts", { p_refs: review ? [review.plan_ref] : [] }, !!review);
  const openReview = (r: R, trigger: HTMLButtonElement) => { reviewTrigger.current = trigger; setFeedback(null); setReviewId(r.request_id); };
  const closeReview = () => { if (actionLock.current) return; setReviewId(null); requestAnimationFrame(() => { if (reviewTrigger.current?.isConnected) reviewTrigger.current.focus(); else listHead.current?.focus(); }); };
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
    return r.paid_at ? (r.refund_status === "refunded" ? ["ref", "Refunded"] : r.refund_status === "pending" ? ["ref", "Refunding"] : r.refund_status === "failed" ? ["bad", "Refund failed"] : ["ok", `Paid ${rupees(r.paid_amount)}`]) : free ? ["ok", "Free"] : ["no", "Not paid"];
  };
  const statusLabel = (r: R) => r.expired ? "Expired" : r.status === "waitlisted" ? `Waitlist #${lineNo.get(r.request_id) ?? "?"}` : r.status === "pending" ? "Pending" : r.status === "attended" ? "Checked in" : r.status.charAt(0).toUpperCase() + r.status.slice(1);
  const eventTitle = (r: R) => evOf(r)?.title.split(" · ")[0] || r.plan_ref;
  const eventInfo = (r: R) => { const e = evOf(r); return `${e ? `${relDay(e.date, today)} · ${e.time}` : r.plan_date} · ${cityName(r.city_slug)}`; };
  const avatar = (r: R) => r.avatar_url ? <img className="rq-av" src={r.avatar_url} alt="" /> : <span className="rq-av ph" aria-hidden="true">{(r.display_name || "?")[0]}</span>;
  const chip = (r: R) => <span className={`rq-st ${r.expired ? "expired" : r.status}`}>{statusLabel(r)}</span>;
  const payChip = (r: R) => { const [tone, label] = payment(r); return <span className={`pay-chip ${tone}`}>{label}</span>; };
  useEffect(() => { pg.setPage(1); expiredPg.setPage(1); }, [event, host, date, day, status, minScore, q, dashboardScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = () => { setEvent(""); setHost(""); setDate("upcoming"); setDay(""); setStatus("pending"); setMinScore(""); setQ(""); };

  const confirmedSeats = list.reduce((total, r) => total + (r.status === "approved" || r.status === "attended" ? r.party_size : 0), 0);
  const shown = list.length + expired.length;
  const requestedSeats = all.reduce((total, r) => total + r.party_size, 0);

  async function setTo(r: R, s: "approved" | "declined") {
    if (actionLock.current || !auth.client) return;
    actionLock.current = true; setUpdating(true); setFeedback(null);
    const notify = (text: string, error = false) => { setFeedback({ text, error }); };
    try {
      const client = auth.client;
      const stale = "Request status, party size or access changed. Review the refreshed list before trying again.";
      if (s === "approved") {
        const { data, error } = await client.rpc("admin_approve_seat_request", {
          p_id: r.request_id, p_ref: r.plan_ref, p_expected_status: r.status, p_party_size: r.party_size,
        }).single<{ outcome: string; available_seats: number | null }>();
        load();
        if (error) return notify("Couldn't update: " + error.message, true);
        if (data?.outcome === "waitlisted") {
          const seats = data.available_seats;
          return notify(`${seats} seat${seats === 1 ? "" : "s"} available · ${r.party_size} requested. On the waiting list.`);
        }
        return notify(data?.outcome === "approved" ? "Approved ✓" : stale, data?.outcome !== "approved");
      }
      if (!(await confirm({ title: `Decline ${r.full_name || r.display_name}?`, body: "They get a 'Not this time' notification for this plan.", danger: true, ok: "Decline" }))) return;
      const { data, error } = await client.from("plan_requests").update({ status: s }).eq("id", r.request_id)
        .eq("status", r.status).eq("party_size", r.party_size).select("id");
      if (error) return notify("Couldn't update: " + error.message, true);
      load();
      notify(data?.length ? "Declined ✓" : stale, !data?.length);
    } catch { notify("Couldn’t confirm the change. Refresh the request status before retrying.", true); }
    finally { actionLock.current = false; setUpdating(false); }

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
          <div className="seat-v3-status" role="group" aria-label="Request status">{([["pending","Pending"],["approved","Approved"],["waitlisted","Waitlist"],["","All"]] as const).map(([key,label]) => <button type="button" key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>{label} <span>{rows ? count(key) : "…"}</span></button>)}</div>
          <div className="ops-filter-summary"><span>{DATES.find(([k]) => k === date)?.[1]}{!["pending","approved","waitlisted",""].includes(status) ? " · " + STATUS.find(([k]) => k === status)?.[1] : ""}{event ? " · " + (events.find(x => x.ref === event)?.label ?? "Event selected") : ""}{host ? " · " + host : ""}{minScore ? " · Score " + minScore + "+" : ""}</span><button type="button" className="adm-link" onClick={clear}>Reset filters</button></div>
        </div>
      </>}
      {!dashboardScope && <div className="sr-filters" hidden={!showFilters}>
        <label><span>Event</span><select className="select" value={event} onChange={(e) => setEvent(e.target.value)}>
          <option value="">All events ({events.length})</option>
          {events.map((e) => <option key={e.ref} value={e.ref}>{e.label} ({e.n})</option>)}</select></label>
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
          : <><b>{list.length}</b> {status === "pending" ? "pending" : "matching"} requests{status === "pending" ? " · Oldest first" : ` · ${confirmedSeats} confirmed seats`}{expired.length ? ` · ${expired.length} expired` : ""}</>}</span>}
        {sel && <Link className="btn btn-white btn-sm" href={eventUrl(sel)}>Plan page</Link>}
        <button className="btn btn-white btn-sm" onClick={load} disabled={requestQuery.loading} aria-label="Refresh">↻ Refresh</button>
      </div>
      {!review && feedback && <p className={"seat-v3-feedback " + (feedback.error ? "error" : "")} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {requestQuery.error ? <p role="alert">Couldn’t load seat requests. <button type="button" onClick={load}>Retry</button></p> : !rows ? <div className="skeleton" style={{ minHeight: 160 }} /> : !list.length ? <Empty>No seat requests match these filters.</Empty> : (
        <div className="seat-v3-list" role="list" aria-label="Seat requests">
          <div className="seat-v3-columns" aria-hidden="true"><span>Guest</span><span>Event</span><span>Score</span><span>Payment</span><span>Status</span><span>Action</span></div>
          {pg.items.map(r => <div key={r.request_id} role="listitem"><button type="button" className={`seat-v3-row s-${r.expired ? "expired" : r.status}`} aria-label={`${r.status === "pending" || r.status === "waitlisted" ? "Review" : "View"} request for ${r.full_name || r.display_name}, ${eventTitle(r)}, ${statusLabel(r)}, email ${emailLabel(r.request_id)}`} onClick={e => openReview(r, e.currentTarget)}>
            <span className="seat-v3-person">{avatar(r)}<span className="rq-id"><b>{r.full_name || r.display_name}</b><small>#{r.request_id} · {r.party_size} {r.party_size === 1 ? "seat" : "seats"}</small></span></span>
            <span className="seat-v3-event"><b>{eventTitle(r)}</b><small>{eventInfo(r)}</small></span>
            <span className="seat-v3-score"><span className="seat-v3-mobile-label">Score </span><span className="score-pill">{r.profile_score}</span></span>
            <span className="seat-v3-pay">{payChip(r)}</span>
            <span className="seat-v3-state">{chip(r)}<small className="muted" style={{ display: "block" }}>Email · {emailLabel(r.request_id)}{emailByRequest.get(r.request_id)?.state_changed_at && ` · ${fmtDT(emailByRequest.get(r.request_id)?.state_changed_at)}`}</small></span>
            <span className="seat-v3-review"><span>{r.status === "pending" || r.status === "waitlisted" ? "Review" : "Details"}</span> <span aria-hidden="true">›</span></span>
          </button></div>)}
        </div>
      )}
      <Pager pg={pg} />
      {expired.length > 0 && <details className="sr-expired">
        <summary>⌛ Expired requests ({expired.length}) <small>not answered before the event started; the member was told</small></summary>
        <ul>{expiredPg.items.map((r) => { const e = evOf(r); return <li key={r.request_id}><b>{r.full_name || r.display_name}</b> · {e ? e.title.split(" · ")[0] : r.plan_ref} · {r.plan_date} · requested {fmtDT(r.requested_at)} · email {emailLabel(r.request_id)}</li>; })}</ul><Pager pg={expiredPg} />
      </details>}
      <Modal open={!!review} onClose={closeReview} title="Request details">
        {review && <div className="seat-v3-detail">
          <div className="seat-v3-detail-scroll">
            <div className="seat-v3-detail-person">{avatar(review)}<div><h2 tabIndex={-1} ref={reviewHeading}>{review.full_name || review.display_name}</h2><small>Request #{review.request_id} · {review.party_size} {review.party_size === 1 ? "seat" : "seats"}</small></div>{chip(review)}</div>
            <section className="seat-v3-detail-section"><h3>Event</h3><b>{eventTitle(review)}</b><p>{eventInfo(review)} · {hostOf(review)}</p>{evOf(review) && <p className="seat-capacity">Capacity: <b>{evOf(review)!.seats}</b> seats · <b>{capacity.data?.[0] ? Math.max(0, evOf(review)!.seats - capacity.data[0].approved_seats) : "…"}</b> available (last loaded){capacity.error && <button type="button" className="adm-link" onClick={capacity.reload}>Retry availability</button>}</p>}{evOf(review) && <Link className="adm-link" href={eventUrl(evOf(review)!)}>View event ↗</Link>}</section>
            <section className="seat-v3-detail-section"><h3>Booking details</h3><dl className="seat-v3-detail-facts">
              <div><dt>Requested</dt><dd>{fmtDT(review.requested_at)}</dd></div>
              <div><dt>Profile score</dt><dd><span className="score-pill">{review.profile_score}</span> / 100</dd></div>
              <div><dt>Verification</dt><dd>{CONFIG.mobileVerification ? (review.phone_verified ? "WhatsApp ✓ · " : "WhatsApp ✕ · ") : ""}{review.email_verified ? "Email ✓" : "Email ✕"}</dd></div>
              <div><dt>Payment</dt><dd>{payChip(review)}</dd></div>
              {review.paid_at && <div><dt>Paid at</dt><dd>{fmtDT(review.paid_at)}</dd></div>}
              {review.decided_at && <div><dt>Decided at</dt><dd>{fmtDT(review.decided_at)}</dd></div>}
            </dl></section>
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
            {feedback && <p className={"seat-v3-feedback " + (feedback.error ? "error" : "")} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
            {review.expired ? <p className="muted">Expired when the event started. No changes allowed.</p> : ["pending", "waitlisted", "approved", "declined"].includes(review.status) ? <div className="rq-acts">
              {review.status !== "declined" && <button type="button" className="no" disabled={updating || requestQuery.loading} onClick={() => setTo(review, "declined")}>Decline</button>}
              {review.status !== "approved" && <button type="button" className="ok" disabled={updating || requestQuery.loading} onClick={() => setTo(review, "approved")}>Approve</button>}
            </div> : <p className="muted">No actions available for this request.</p>}
            {updating && <p role="status" className="muted">Updating request…</p>}
          </div>
        </div>}
      </Modal>
    </motion.section>
  );
}
