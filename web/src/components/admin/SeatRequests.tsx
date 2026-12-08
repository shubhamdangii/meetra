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
import { Empty, Pager, cityName, fmtDT, usePaged, useRpc } from "./shared";
import { rupees } from "@/lib/razorpay";
import { CONFIG } from "@/lib/config";

type R = {
  request_id: number; plan_ref: string; plan_date: string; city_slug: string; display_name: string; full_name: string | null; avatar_url: string | null;
  phone: string | null; instagram_url: string | null; linkedin_url: string | null; occupation: string | null; profile_score: number;
  phone_verified: boolean; email_verified: boolean; status: string; party_size: number; icebreaker: string | null; requested_at: string; decided_at: string | null; paid_amount: number | null; paid_at: string | null; refund_status: string | null; expired?: boolean;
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
  const auth = useAuth(); const { adminById: byId, today, toast, confirm } = useApp();
  const requestQuery = useRpc<R[]>("admin_all_requests", { p_from: dashboardScope?.from ?? null, p_to: dashboardScope?.to ?? null });
  const rows = requestQuery.data;
  const load = requestQuery.reload;
  const actionLock = useRef(false);
  const [updating, setUpdating] = useState(false);
  const [event, setEvent] = useState(""); const [host, setHost] = useState(""); const [date, setDate] = useState<(typeof DATES)[number][0]>("upcoming");
  const [q, setQ] = useState(""); const [showFilters, setShowFilters] = useState(false);
  const [day, setDay] = useState(""); const [status, setStatus] = useState(""); const [minScore, setMinScore] = useState("");

  const [about, setAbout] = useState<Map<number, { three_words: string[]; prompt_a: string | null }>>(new Map());
  useEffect(() => {
    setAbout(new Map());
    if (!auth.client || !rows?.length) return;
    let active = true;
    const client = auth.client;
    void (async () => {
      const pr = await client.from("plan_requests").select("id,user_id").in("id", rows.map(r => r.request_id).slice(0, 500));
      const uids = [...new Set(((pr.data ?? []) as { id: number; user_id: string }[]).map(x => x.user_id))];
      const us = uids.length ? await client.from("users").select("id,three_words,prompt_a").in("id", uids) : { data: [] };
      const byU = new Map(((us.data ?? []) as { id: string; three_words: string[]; prompt_a: string | null }[]).map(u => [u.id, u]));
      if (active) setAbout(new Map(((pr.data ?? []) as { id: number; user_id: string }[]).flatMap(x => { const u = byU.get(x.user_id); return u ? [[x.id, u] as const] : []; })));
    })().catch(() => {});
    return () => { active = false; };
  }, [auth.client, rows]);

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
  const count = (s: string) => matching.filter((r) => !r.expired && (s === "confirmed" ? ["approved", "attended"].includes(r.status) : r.status === s)).reduce((n,r) => n + (s === "confirmed" ? r.party_size : 1), 0);
  useEffect(() => { pg.setPage(1); expiredPg.setPage(1); }, [event, host, date, day, status, minScore, q, dashboardScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = () => { setEvent(""); setHost(""); setDate("upcoming"); setDay(""); setStatus(""); setMinScore(""); setQ(""); };

  const confirmedSeats = list.reduce((total, r) => total + (r.status === "approved" || r.status === "attended" ? r.party_size : 0), 0);
  const shown = list.length + expired.length;
  const requestedSeats = all.reduce((total, r) => total + r.party_size, 0);

  async function setTo(r: R, s: "approved" | "declined") {
    if (actionLock.current || !auth.client) return;
    actionLock.current = true; setUpdating(true);
    try {
      const client = auth.client;
      const stale = "Request status, party size or access changed. Review the refreshed list before trying again.";
      if (s === "approved") {
        const { data, error } = await client.rpc("admin_approve_seat_request", {
          p_id: r.request_id, p_ref: r.plan_ref, p_expected_status: r.status, p_party_size: r.party_size,
        }).single<{ outcome: string; available_seats: number | null }>();
        load();
        if (error) return toast("Couldn't update: " + error.message);
        if (data?.outcome === "waitlisted") {
          const seats = data.available_seats;
          return toast(`${seats} seat${seats === 1 ? "" : "s"} available · ${r.party_size} requested. On the waiting list.`);
        }
        return toast(data?.outcome === "approved" ? "Approved ✓" : stale);
      }
      if (!(await confirm({ title: `Decline ${r.full_name || r.display_name}?`, body: "They get a 'Not this time' notification for this plan.", danger: true, ok: "Decline" }))) return;
      const { data, error } = await client.from("plan_requests").update({ status: s }).eq("id", r.request_id)
        .eq("status", r.status).eq("party_size", r.party_size).select("id");
      if (error) return toast("Couldn't update: " + error.message);
      load();
      toast(data?.length ? "Declined ✓" : stale);
    } catch { toast("Couldn’t confirm the change. Refresh the request status before retrying."); }
    finally { actionLock.current = false; setUpdating(false); }

  }

  return (
    <motion.section className="ops-seat" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {dashboardScope && <p className="ev-focus">
        <strong>{dashboardScope.kind}</strong> · {dashboardScope.city ? cityName(dashboardScope.city) : "All cities"} · {dashboardScope.from}{dashboardScope.from !== dashboardScope.to && ` to ${dashboardScope.to}`} · <button type="button" className="adm-link" onClick={clearScope}>Clear dashboard filters</button>
      </p>}
      {!dashboardScope && <>
        <div className="ops-kpis">
          <button type="button" className="ops-kpi pending" aria-pressed={status === "pending"} onClick={() => setStatus(status === "pending" ? "" : "pending")}><span>To review</span><b>{rows ? count("pending") : "…"}</b><small>Waiting for a decision</small></button>
          <button type="button" className="ops-kpi" aria-pressed={status === "approved"} onClick={() => setStatus(status === "approved" ? "" : "approved")}><span>Approved</span><b>{rows ? count("approved") : "…"}</b><small>{rows ? count("confirmed") : "…"} confirmed seats</small></button>
          <button type="button" className="ops-kpi" aria-pressed={status === "waitlisted"} onClick={() => setStatus(status === "waitlisted" ? "" : "waitlisted")}><span>Waitlisted</span><b>{rows ? count("waitlisted") : "…"}</b><small>Waiting for a seat</small></button>
        </div>
        <div className="ops-search"><input className="adm-search" aria-label="Search seat requests" placeholder="Search guest or event" value={q} onChange={e => setQ(e.target.value)} /><button type="button" className="btn btn-white btn-sm" aria-expanded={showFilters} onClick={() => setShowFilters(v => !v)}>Filters {showFilters ? "↑" : "↓"}</button></div>
        <div className="ops-filter-summary"><span>{DATES.find(([k]) => k === date)?.[1]} · {STATUS.find(([k]) => k === status)?.[1]}{event ? " · Event selected" : ""}{host ? " · Host selected" : ""}{minScore ? " · Score " + minScore + "+" : ""}</span><button type="button" className="adm-link" onClick={clear}>Reset filters</button></div>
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
      <div className="sr-bar ops-listhead">
        {rows && <span className="sr-sum">{dashboardScope
          ? <><b>{shown}</b> {shown === 1 ? "request" : "requests"} · <b>{requestedSeats}</b> {requestedSeats === 1 ? "seat" : "seats"}</>
          : <><b>{list.length}</b> matching requests · {confirmedSeats} confirmed seats{expired.length ? ` · ${expired.length} expired` : ""}</>}</span>}
        {sel && <Link className="btn btn-white btn-sm" href={eventUrl(sel)}>Plan page</Link>}
        <button className="btn btn-white btn-sm" onClick={load} disabled={requestQuery.loading} aria-label="Refresh">↻ Refresh</button>
      </div>
      {requestQuery.error ? <p role="alert">Couldn’t load seat requests. <button type="button" onClick={load}>Retry</button></p> : !rows ? <div className="skeleton" style={{ minHeight: 160 }} /> : !list.length ? <Empty>No seat requests match these filters.</Empty> : (
        <div className="rq-list">{pg.items.map((r) => {
          const e = evOf(r);
          const ab = about.get(r.request_id);
          const free = e && (e.priceType === "free" || e.price === 0);
          const pay = r.paid_at ? (r.refund_status === "refunded" ? ["ref", "Refunded"] : r.refund_status === "pending" ? ["ref", "Refunding"] : r.refund_status === "failed" ? ["bad", "Refund failed"] : ["ok", `Paid ${rupees(r.paid_amount)}`]) : free ? ["ok", "Free"] : ["no", "Not paid"];
          const stLabel = r.expired ? "Expired" : r.status === "waitlisted" ? `Waiting list · #${lineNo.get(r.request_id) ?? "?"} in line` : r.status === "pending" ? "Waiting for you" : r.status === "attended" ? "Checked in" : r.status[0].toUpperCase() + r.status.slice(1);
          return (
            <motion.article key={r.request_id} className={`rq s-${r.expired ? "expired" : r.status}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <div className="rq-top">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.avatar_url ? <img className="rq-av" src={r.avatar_url} alt="" /> : <span className="rq-av ph">{(r.display_name || "?")[0]}</span>}
                <div className="rq-id"><b>{r.full_name || r.display_name}{r.party_size > 1 ? <em> +{r.party_size - 1}</em> : null}</b><small>{"Request #" + r.request_id + " · " + r.party_size + (r.party_size === 1 ? " seat" : " seats")}</small></div>
                <span className={`rq-st ${r.status}`}>{stLabel}</span>
              </div>
              {dashboardScope || event ? <div className="rq-event"><b>{e ? e.title.split(" · ")[0] : r.plan_ref}</b><span>{e ? `${relDay(e.date, today)} · ${e.time}` : r.plan_date} · {cityName(r.city_slug)} · {hostOf(r)}</span></div> : <button type="button" className="rq-event" onClick={() => setEvent(r.plan_ref)}><b>{e ? e.title.split(" · ")[0] : r.plan_ref}</b><span>{e ? `${relDay(e.date, today)} · ${e.time}` : r.plan_date} · {cityName(r.city_slug)} · {hostOf(r)}</span></button>}
              <dl className="rq-facts">
                <div><dt>Requested</dt><dd>{fmtDT(r.requested_at)}</dd></div>
                <div><dt>Profile</dt><dd><span className="score-pill">{r.profile_score}</span></dd></div>
                <div><dt>Verified</dt><dd>{CONFIG.mobileVerification ? (r.phone_verified ? "WhatsApp ✓" : "WhatsApp ✕") : ""}{r.email_verified ? `${CONFIG.mobileVerification ? " · " : ""}Email ✓` : "Email ✕"}</dd></div>
                <div><dt>Payment</dt><dd><span className={`pay-chip ${pay[0]}`}>{pay[1]}</span></dd></div>
              </dl>
              <details className="ops-guest-details"><summary>Guest details &amp; contact</summary>
              <p className="ops-occupation">{r.occupation || "No occupation added"}</p>
              {(ab?.three_words?.length || r.icebreaker || ab?.prompt_a) ? <div className="rq-about">
                {ab?.three_words?.length ? <div className="rq-words">{ab.three_words.map((w) => <span key={w}>{w}</span>)}</div> : null}
                {r.icebreaker ? <p>&ldquo;{r.icebreaker}&rdquo;</p> : ab?.prompt_a ? <p>&ldquo;{ab.prompt_a}&rdquo;</p> : null}
              </div> : null}
                <div className="rq-contact">
                  {r.phone ? <a href={`https://wa.me/${r.phone.replace("+", "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a> : <span className="muted">No phone</span>}
                  {r.instagram_url && <a href={r.instagram_url} target="_blank" rel="noopener noreferrer">Instagram</a>}
                  {r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
                </div>
              </details>
              <div className="rq-foot">
                {!r.expired && ["pending", "waitlisted", "approved", "declined"].includes(r.status) && <div className="rq-acts">
                  {r.status !== "approved" && <motion.button whileTap={{ scale: 0.95 }} className="ok" disabled={updating || requestQuery.loading} onClick={() => setTo(r, "approved")}>Approve</motion.button>}
                  {r.status !== "declined" && <motion.button whileTap={{ scale: 0.95 }} className="no" disabled={updating || requestQuery.loading} onClick={() => setTo(r, "declined")}>Decline</motion.button>}
                </div>}
                {r.expired && <span className="muted" style={{ fontSize: 13 }}>Expired when the event started. Nothing can be changed.</span>}
              </div>
            </motion.article>
          );
        })}</div>
      )}
      <Pager pg={pg} />
      {expired.length > 0 && <details className="sr-expired">
        <summary>⌛ Expired requests ({expired.length}) <small>not answered before the event started; the member was told</small></summary>
        <ul>{expiredPg.items.map((r) => { const e = evOf(r); return <li key={r.request_id}><b>{r.full_name || r.display_name}</b> · {e ? e.title.split(" · ")[0] : r.plan_ref} · {r.plan_date} · requested {fmtDT(r.requested_at)}</li>; })}</ul><Pager pg={expiredPg} />
      </details>}
    </motion.section>
  );
}
