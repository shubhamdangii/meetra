"use client";
// Interest: how many people swiped ♥ / ✕ on each plan, how many asked for a seat, how full it is.
// Sort + search + 10 per page; on phones each plan is a labelled card.
import { motion } from "framer-motion";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "../AppProvider";
import { type MeetEvent, eventUrl, ideaFromRef, relDay } from "@/lib/events";
import { Empty, Pager, cityName, usePaged, useRpc } from "./shared";

type Sum = { plan_ref: string; interested: number; skipped: number; requests: number; approved_seats: number; waitlisted: number };
type Row = Sum & { e: MeetEvent; rate: number; swipes: number; fill: number };
const SORTS: [string, string][] = [["interested", "Most ♥ interested"], ["requests", "Most seat requests"], ["rate", "Best interest %"], ["fill", "Fullest first"], ["day", "Soonest first"]];

export function AdminInterest({ cities }: { cities: string[] | null }) {   // null = main admin: every city
  const { adminAll: all, today } = useApp();
  const s = useRpc<Sum[]>("admin_interest_summary");
  const [sort, setSort] = useState("interested"); const [q, setQ] = useState(""); const [when, setWhen] = useState("upcoming"); const [activeOnly, setActiveOnly] = useState(false);

  const rows = useMemo(() => {
    const by = new Map((s.data ?? []).map((x) => [x.plan_ref, x]));
    return all.filter((e) => (!cities || cities.includes(e.city)) && (when === "all" || (when === "upcoming" ? e.day >= 0 : e.day < 0))
      && (!q || `${e.title} ${e.area}`.toLowerCase().includes(q.toLowerCase())))
      .map((e): Row => {
        const x = by.get(e.id) ?? { plan_ref: e.id, interested: 0, skipped: 0, requests: 0, approved_seats: 0, waitlisted: 0 };
        const swipes = x.interested + x.skipped;
        return { ...x, e, swipes, rate: swipes ? x.interested / swipes : 0, fill: e.seats ? x.approved_seats / e.seats : 0 };
      })
      .filter((r) => !activeOnly || r.swipes || r.requests)
      .sort((a, b) => sort === "day" ? a.e.date.getTime() - b.e.date.getTime() : (Number(b[sort as keyof Row]) - Number(a[sort as keyof Row])) || a.e.date.getTime() - b.e.date.getTime());
  }, [all, cities, s.data, sort, q, when, activeOnly]);
  const pg = usePaged(rows, 10);
  // event types with no date yet that people ♥ in Discover: plan these first
  const ideas = useMemo(() => (s.data ?? []).map((x) => ({ x, i: ideaFromRef(x.plan_ref) }))
    .filter((r) => r.i && (!cities || cities.includes(r.i.city)) && (!q || r.i.type.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.x.interested - a.x.interested || a.x.skipped - b.x.skipped), [s.data, cities, q]);
  const tot = (k: keyof Sum) => rows.reduce((n, r) => n + Number(r[k]), 0);

  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="dash-cards" style={{ marginBottom: 12 }}>
        {([["interested", "♥ Interested"], ["skipped", "✕ Skipped"], ["requests", "🎟 Seat requests"], ["waitlisted", "🕒 Waiting list"]] as [keyof Sum, string][]).map(([k, l]) => (
          <div key={k} className="dash-card"><b>{tot(k)}</b><small>{l}</small></div>
        ))}
      </div>
      <div className="sr-filters">
        <label><span>Search</span><input className="select" placeholder="Plan or area…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label><span>Sort by</span><select className="select" value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span>When</span><select className="select" value={when} onChange={(e) => setWhen(e.target.value)}><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="all">All dates</option></select></label>
      </div>
      <label className="check" style={{ margin: "0 0 12px" }}><input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} /> Only plans with swipes or requests</label>
      {ideas.length > 0 && <div style={{ marginBottom: 16 }}>
        <h3 style={{ margin: "4px 0 8px", fontSize: 16 }}>✨ Event ideas people want (no date yet)</h3>
        <div className="tbl-wrap"><table className="adm-tbl">
          <thead><tr><th>Event type</th><th>City</th><th>♥ Interested</th><th>✕ Skipped</th></tr></thead>
          <tbody>{ideas.map(({ x, i }) => <tr key={x.plan_ref}><td>{i!.type}</td><td>{cityName(i!.city)}</td><td className={`num ${x.interested >= 10 ? "hot" : ""}`}>{x.interested}</td><td className="num">{x.skipped}</td></tr>)}</tbody>
        </table></div>
      </div>}
      {!s.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !rows.length ? <Empty>No plans match.</Empty> : (
        <ul className="int-list">{pg.items.map((r) => {
          const pct = r.swipes ? Math.round(r.rate * 100) : null; const fill = Math.round(r.fill * 100);
          return (
            <li key={r.e.id}>
              <div className="int-main"><Link href={eventUrl(r.e)} className="adm-link"><b>{r.e.emoji} {r.e.title}</b></Link>
                <small>{relDay(r.e.date, today)} · {r.e.time} · {r.e.area}, {cityName(r.e.city)}</small></div>
              <div className="int-nums">
                <span className={r.interested >= 10 ? "hot" : ""}><b>♥ {r.interested}</b><small>interested</small></span>
                <span><b>✕ {r.skipped}</b><small>skipped</small></span>
                <span><b>{pct == null ? "-" : `${pct}%`}</b><small>liked it</small></span>
                <span><b>🎟 {r.requests}</b><small>requests</small></span>
              </div>
              <div className="int-fill" aria-label={`${r.approved_seats} of ${r.e.seats} seats filled`}><i style={{ width: `${fill}%` }} /><small>{r.approved_seats}/{r.e.seats} seats{r.waitlisted ? ` · ${r.waitlisted} waiting` : ""}</small></div>
            </li>
          );
        })}</ul>
      )}
      <Pager pg={pg} />
    </motion.section>
  );
}
