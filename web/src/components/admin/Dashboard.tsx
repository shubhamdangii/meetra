"use client";
// Admin dashboard (2 Dec 2026): one time filter + one city filter for everything, numbers in one line,
// two simple charts with every value written out, the next events, and hosts by rating. No chart library.
import { motion } from "framer-motion";
import { CONVERSION_FIELDS, conversionCityTotals, conversionTotals, type ConversionRow } from "@/lib/conversion-report";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useApp } from "../AppProvider";
import { ALL_CITIES, LoadError, Empty, cityOpt, cityName, fmtDT, useCall, useRpc } from "./shared";

import type { DashboardEventScope } from "../EventLibrary";

import type { DashboardRequestScope } from "./SeatRequests";

type Dash = {
  from: string; to: string;
  events: { live: number; upcoming: number; completed: number; hidden: number; no_host: number; seats: number; booked: number };
  requests: { total: number; pending: number; confirmed: number; waitlisted: number; declined: number; expired: number; cancelled: number };
  per_day: { day: string; events: number; requests: number }[];
  next: { id: number; title: string; city: string; starts_at: string; seats: number; booked: number; host: string | null }[];
  hosts: { id: number; name: string; city: string; avg_rating: number | null; reviews: number; events: number; guests: number }[];
};
type Range = "today" | "tomorrow" | "week" | "month";
const RANGES: [Range, string][] = [["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "Next 7 days"], ["month", "This month"]];
const ist = (ms: number) => new Date(ms + 5.5 * 36e5).toISOString().slice(0, 10);
function rangeDates(r: Range): [string, string] {
  const now = Date.now(), today = ist(now);
  if (r === "today") return [today, today];
  if (r === "tomorrow") { const t = ist(now + 864e5); return [t, t]; }
  if (r === "week") return [today, ist(now + 6 * 864e5)];
  const [y, m] = today.split("-").map(Number); const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${today.slice(0, 8)}01`, `${today.slice(0, 8)}${String(last).padStart(2, "0")}`];
}
const dayLabel = (d: string) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export function AdminDashboard({ openRequests, openEvents, openEvent, rangeParam, city, onFilter, quickAction }: {
  quickAction: (tab: "events" | "requests" | "door" | "payments") => void;
  openEvents: (scope: DashboardEventScope) => void;
  openRequests: (scope: DashboardRequestScope) => void;
  openEvent: (id: number) => void;
  rangeParam: string | null;
  city: string;
  onFilter: (key: "range" | "dashCity", value: string) => void;
}) {
  const range = RANGES.find(([value]) => value === rangeParam)?.[0] ?? "week";
  const [from, to] = useMemo(() => rangeDates(range), [range]);
  const d = useRpc<Dash>("admin_dashboard_range", { p_from: from, p_to: to, p_city: city || null });
  // always fresh numbers: reload when the admin comes back to this tab or window
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") d.reload(); };
    window.addEventListener("focus", again); document.addEventListener("visibilitychange", again);
    return () => { window.removeEventListener("focus", again); document.removeEventListener("visibilitychange", again); };
  }, [d.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const refund = useRpc<{ pending_refunds: number; pending_amount: number }>("admin_payments_summary");
  const x = d.data;
  const cards: [string, number | undefined, DashboardEventScope["kind"] | DashboardRequestScope["kind"]][] = [
    ["📅", x?.events.upcoming, "Upcoming"], ["✅", x?.requests.confirmed, "Confirmed seats"],
    ["⏳", x?.requests.pending, "To review"], ["🟢", x?.events.live, "Live events"],
    ["🎟", x?.requests.total, "Seat requests"], ["🕒", x?.requests.waitlisted, "Waiting list"], ["🏁", x?.events.completed, "Completed"],
  ];
  const metric = ([ic, n, l]: typeof cards[number]) => (
    <button key={l} type="button" className="dash-kpi" onClick={() => { if (l === "Live events" || l === "Upcoming" || l === "Completed") openEvents({ kind: l, from, to, city }); else if (l !== "Live events without a host") openRequests({ kind: l, from, to, city }); }}>
      <span aria-hidden="true">{ic}</span><b>{n ?? "·"}</b><small>{l === "Seat requests" ? "Requests (excluding cancelled)" : l}</small>
    </button>);
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="dash">
      <div className="dash-top">
        <label>Date range<select value={range} onChange={e => onFilter("range", e.target.value)} aria-label="Date range">
          {RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select></label>
        <label>City<select className="dash-city" value={city} onChange={(e) => onFilter("dashCity", e.target.value)} aria-label="City">
          <option value="">All cities</option>{ALL_CITIES.map((c) => <option key={c} value={c}>{cityOpt(c)}</option>)}
        </select></label>
      </div>
      <p className="dash-when">{from === to ? dayLabel(from) : `${dayLabel(from)} to ${dayLabel(to)}`}{city ? ` · ${cityName(city)}` : " · all cities"}</p>

      {d.error ? <LoadError label="dashboard totals" retry={d.reload} /> : !x ? <div className="skeleton" style={{ minHeight: 260 }} /> : <>
        {(x.events.no_host > 0 || x.requests.pending > 0 || !!refund.data?.pending_refunds) && <section className="dash-attention">
          <h2>Needs attention</h2>
          <div className="dash-alerts">
            {!!refund.data?.pending_refunds && <button type="button" onClick={() => quickAction("payments")}><span aria-hidden="true">↩️</span><span><b>{refund.data.pending_refunds}</b> pending refunds · ₹{(refund.data.pending_amount / 100).toLocaleString("en-IN")} (all cities)</span><span className="dash-arrow" aria-hidden="true">→</span></button>}
            {x.requests.pending > 0 && <button type="button" onClick={() => openRequests({ kind: "To review", from, to, city })}><span aria-hidden="true">🎟</span><span><b>{x.requests.pending}</b> seat {x.requests.pending === 1 ? "request waits" : "requests wait"} for you</span><span className="dash-arrow" aria-hidden="true">→</span></button>}
            {x.events.no_host > 0 && <button type="button" onClick={() => openEvents({ kind: "Live events without a host", from, to, city })}><span aria-hidden="true">🎙️</span><span><b>{x.events.no_host}</b> live {x.events.no_host === 1 ? "event has" : "events have"} no host</span><span className="dash-arrow" aria-hidden="true">→</span></button>}
          </div>
        </section>}
        <section className="dash-quick"><h2 className="dash-summary-title">Quick actions</h2><div className="dash-quick-grid">{([["events","Manage events"],["requests","Review seat requests"],["door","Door check-in"],["payments","Payments & refunds"]] as const).map(([tab,label]) => <button type="button" key={tab} onClick={() => quickAction(tab)}>{label} <span aria-hidden="true">→</span></button>)}</div></section>
        <h2 className="dash-summary-title">Overview</h2>
        <div className="dash-strip">{cards.slice(0, 4).map(metric)}</div>

        <div className="dash-two">
          <Panel title="Next events · seats filled"><Next rows={x.next} openEvent={openEvent} /></Panel>
          <Panel title="Seat requests by status"><Split r={x.requests} /></Panel>
        </div>
        <h2 className="dash-summary-title dash-secondary-title">More statistics</h2>
        <div className="dash-strip dash-secondary">{cards.slice(4).map(metric)}</div>
        <div className="dash-two">
          <Panel title="Seat requests per day"><PerDay data={x.per_day} /></Panel>
          <Panel title="Hosts by rating"><Hosts rows={x.hosts} /></Panel>
        </div>
      </>}
      <ConversionPanel city={city} />
      <div className="dash-maintenance"><RefreshCache /></div>
    </motion.section>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="dash-panel"><h4>{title}</h4>{children}</div>;
}

/** One bar per day, the number written on every bar; long ranges show every few day labels. */
function PerDay({ data }: { data: Dash["per_day"] }) {
  const total = data.reduce((s, p) => s + p.requests, 0);
  if (!total) return <Empty>No seat requests in this time.</Empty>;
  const max = Math.max(1, ...data.map((p) => p.requests)); const step = data.length > 14 ? 5 : data.length > 7 ? 2 : 1;
  return (
    <div className="dash-days" role="region" aria-label="Daily seat requests chart" tabIndex={0}>
      <p className="dash-sub"><b>{total}</b> requests</p>
      <div className="dash-cols" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`, "--chart-min": `${data.length * 36}px` } as CSSProperties}>{data.map((p, i) => (
        <div key={p.day} className="dash-col" aria-label={`${dayLabel(p.day)}: ${p.requests} requests, ${p.events} events`} title={`${dayLabel(p.day)}: ${p.requests} requests, ${p.events} events`}>
          <span className="v">{p.requests || ""}</span>
          <i style={{ height: `${(p.requests / max) * 100}%` }} />
          <small>{i % step === 0 ? dayLabel(p.day) : ""}</small>
        </div>))}</div>
    </div>
  );
}

/** Request status as one line split in parts, with a plain list under it. */
function Split({ r }: { r: Dash["requests"] }) {
  const parts: [string, number, string][] = [["Other requests (including confirmed)", Math.max(0, r.total - r.pending - r.waitlisted - (r.declined ?? 0) - (r.expired ?? 0)), "#1BB78A"], ["To review", r.pending, "#5E6B3B"], ["Waiting list", r.waitlisted, "#A88B4A"],
    ["Declined", r.declined, "#D6336C"], ["Expired", r.expired, "#8A8597"], ["Cancelled", r.cancelled, "#C9C4D6"]];
  const sum = parts.reduce((s, p) => s + p[1], 0);
  if (!sum) return <Empty>No seat requests in this time.</Empty>;
  return (
    <div>
      <div className="dash-split" aria-hidden="true">{parts.filter((p) => p[1] > 0).map(([l, n, c]) => <i key={l} style={{ width: `${(n / sum) * 100}%`, background: c }} />)}</div>
      <ul className="dash-keys">{parts.map(([l, n, c]) => <li key={l}><i style={{ background: c }} />{l}<b>{n}</b></li>)}</ul>
    </div>
  );
}

function Next({ rows, openEvent }: { rows: Dash["next"]; openEvent: (id: number) => void }) {
  if (!rows.length) return <Empty>No live events in this time.</Empty>;
  return (
    <ul className="dash-occ">{rows.map((e) => {
      const pct = Math.min(100, Math.round((e.booked / Math.max(1, e.seats)) * 100));
      return (
        <li key={e.id}><div className="t"><button type="button" className="adm-link" onClick={() => openEvent(e.id)}>{e.title}</button>{/^QA TEST ONLY\b/i.test(e.title) && <small className="admin-test-label">Test-labelled event · review visibility</small>}<small>{fmtDT(e.starts_at)} · {cityName(e.city)} · {e.host ?? <span className="ev-warn">no host</span>}</small></div>
          <div className="bar"><i className={pct >= 90 ? "full" : ""} style={{ width: `${pct}%` }} /></div>
          <span className="v"><b>{e.booked}</b>/{e.seats}</span></li>
      );
    })}</ul>
  );
}

/** Compact: top 5 hosts by rating, then by guests. */
function Hosts({ rows }: { rows: Dash["hosts"] }) {
  if (!rows.length) return <Empty>No active hosts here yet.</Empty>;
  return (
    <ol className="dash-hosts">{rows.slice(0, 5).map((h, i) => {
      const r = h.avg_rating == null ? null : Number(h.avg_rating);
      return (
        <li key={h.id}><span className="n">{i + 1}</span><b>{h.name}</b><small>{cityName(h.city)}</small>
          <span className="s">{r != null ? <>★ <b>{r.toFixed(1)}</b> ({h.reviews})</> : <span className="muted">no reviews</span>}</span>
          <span className="g">{h.events} events · {h.guests} guests</span></li>
      );
    })}</ol>
  );
}

/** One tap: every open browser (members, hosts, admins) drops its saved copy of the site and reloads with the newest data. */
function RefreshCache() {
  const call = useCall(); const { confirm } = useApp(); const [busy, setBusy] = useState(false);
  async function go() {
    if (busy || !(await confirm({ title: "Refresh everyone's cache?", body: "Every open phone and laptop reloads the site once within a few minutes and shows the newest events and photos. Nobody is logged out.", ok: "Refresh for everyone" }))) return;
    setBusy(true); await call("admin_refresh_cache", {}, "Done ✓ Everyone gets the fresh site within a few minutes"); setBusy(false);
  }
  return <button type="button" className="btn btn-white btn-sm dash-refresh" disabled={busy} onClick={go}>♻️ Refresh everyone&apos;s cache</button>;
}

const sourceNames: Record<string,string> = {google:"Google",other_search:"Other search",chatgpt:"ChatGPT",gemini:"Gemini",perplexity:"Perplexity",other_ai:"Other AI",district:"District",bookmyshow:"BookMyShow",social:"Social media",whatsapp:"WhatsApp",referral:"Other referral",direct_unknown:"Direct / unknown"};
function ConversionPanel({city}:{city:string}) {
  const q = useRpc<ConversionRow[]>("conversion_summary",{p_city:city || null});
  const [source,setSource] = useState("");
  const [view,setView] = useState<"city"|"source">("city");
  const filtered = (q.data ?? []).filter(r=>!source || r.source===source);
  const rows = view === "city" ? conversionCityTotals(filtered) : filtered;
  const totals = conversionTotals(filtered);
  useEffect(() => { const refresh = () => { if (document.visibilityState === "visible") q.reload(); }; window.addEventListener("focus",refresh); return () => window.removeEventListener("focus",refresh); },[q.reload]);
  return <section className="dash-panel">
    <h4>Acquisition &amp; conversions · last 30 days</h4>
    <p className="dash-sub">Visits by landing city; signups by known city; seat requests and current confirmed bookings by event city. New tracking only. These are separate activity counts, not a matched user funnel; unknown landing cities are kept separate.</p>
    <label>Source <select value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option>{Object.entries(sourceNames).map(([s,label])=><option key={s} value={s}>{label}</option>)}</select></label>{" "}<label>Group by <select value={view} onChange={e=>setView(e.target.value as "city"|"source")}><option value="city">City totals</option><option value="source">City and source</option></select></label>{" "}<button type="button" className="btn btn-white btn-sm" onClick={q.reload} disabled={q.loading}>Refresh</button>
    {q.error ? <LoadError label="conversion data" retry={q.reload}/> : q.loading && !q.data ? <p>Loading…</p> : !rows.length ? <Empty>No attributed activity yet.</Empty> :
    <div role="region" aria-label="Conversion results" tabIndex={0} style={{overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",minWidth:580,textAlign:"left"}}>
        <thead><tr>{["City",...(view==="source"?["Source"]:[]),"Visits","Signups","Requests","Confirmed","Paid"].map(h=><th key={h} scope="col" style={{padding:8}}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.city+"-"+r.source} style={{borderTop:"1px solid #ddd"}}><td style={{padding:8}}>{r.city==="unknown"?"Unknown":cityName(r.city)}</td>{view==="source"&&<td>{sourceNames[r.source] ?? r.source}</td>}<td>{r.visits}</td><td>{r.signups}</td><td>{r.requests}</td><td>{r.confirmed}</td><td>{r.paid}</td></tr>)}</tbody>
        <tfoot><tr style={{borderTop:"2px solid #ddd"}}><th scope="row" colSpan={view==="source"?2:1} style={{padding:8}}>Total shown</th>{CONVERSION_FIELDS.map(field=><td key={field}><strong>{totals[field]}</strong></td>)}</tr></tfoot>
      </table>
    </div>}
  </section>;
}
