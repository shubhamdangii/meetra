"use client";
// Interest: how many people swiped ♥ / ✕ on each plan, how many asked for a seat, how full it is.
// Sort + search + 10 per page; on phones each plan is a labelled card.
import { DEMAND_TARGET } from "@/lib/tribes";
import { motion } from "framer-motion";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "../AppProvider";
import { type MeetEvent, eventUrl, ideaFromRef, relDay } from "@/lib/events";
import { ALL_CITIES, LoadError, Empty, Pager, cityName, useCall, usePaged, useRpc } from "./shared";

type Idea = { id: number; city_slug: string; title: string; description: string | null; best_time: string | null; status: string; member_name: string | null; created_at: string };
const IDEA_ST: [string, string][] = [["new", "New"], ["reviewed", "Reviewed"], ["planned", "Planned"], ["declined", "Declined"]];
const WHEN_LABEL: Record<string, string> = { weekday_evening: "Weekday evening", weekend: "Weekend", late_night: "Late night" };

/** Ideas sent from Discover > Add Idea. The team reviews them; an idea never becomes an event on its own. */
function SuggestedIdeas({ cities, q }: { cities: string[] | null; q: string }) {
  const r = useRpc<Idea[]>("admin_plan_ideas"); const call = useCall();
  const [show, setShow] = useState("open");
  const list = (r.data ?? []).filter((i) => (!cities || cities.includes(i.city_slug))
    && (show === "all" || (show === "open" ? ["new", "reviewed"].includes(i.status) : i.status === show))
    && (!q || `${i.title} ${i.description ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const fresh = (r.data ?? []).filter((i) => i.status === "new" && (!cities || cities.includes(i.city_slug))).length;
  const pg = usePaged(list,10,JSON.stringify([show,q]));
  const setStatus = async (i: Idea, status: string) => { if (await call("admin_update_plan_idea", { p_id: i.id, p_status: status }, `Marked ${IDEA_ST.find(([k]) => k === status)?.[1]} ✓`) !== undefined) r.reload(); };
  return <div style={{ marginBottom: 18 }}>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, margin: "4px 0 8px" }}>
      <h3 style={{ fontSize: 16 }}>{cities === null ? "💡 Ideas from Discover" : "Member suggestions"}{fresh ? <span className="st pending" style={{ marginLeft: 8 }}>{fresh} new</span> : null}</h3>
      <select className="select" aria-label="Show ideas" value={show} onChange={(e) => setShow(e.target.value)}><option value="open">New and reviewed</option>{IDEA_ST.map(([k, l]) => <option key={k} value={k}>{l} only</option>)}<option value="all">All ideas</option></select>
    </div>
    {r.error ? <LoadError label="ideas" retry={r.reload} /> : !r.data ? <div className="skeleton" style={{ minHeight: 80 }} /> : !list.length ? <Empty>No ideas here yet.</Empty> : (
      <ul className="int-list">{pg.items.map((i) => <li key={i.id}>
        <div className="int-main"><b>{i.title}</b>
          <small>{cityName(i.city_slug)}{i.best_time ? ` · ${WHEN_LABEL[i.best_time] ?? i.best_time}` : ""} · {new Date(i.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} · {i.member_name ?? "Visitor"}</small>
          {i.description && <p style={{ fontSize: 13, margin: "6px 0 0", overflowWrap: "anywhere" }}>{i.description}</p>}</div>
        <div className="row-actions" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <span className={`st ${i.status === "planned" ? "approved" : i.status === "declined" ? "declined" : "pending"}`}>{IDEA_ST.find(([k]) => k === i.status)?.[1] ?? i.status}</span>
          {IDEA_ST.filter(([k]) => k !== i.status).map(([k, l]) => <button key={k} className="btn btn-white btn-sm" onClick={() => void setStatus(i, k)}>{l}</button>)}
        </div>
      </li>)}</ul>)}
    <Pager pg={pg} />
  </div>;
}

type Sum = { plan_ref: string; interested: number; skipped: number; requests: number; approved_seats: number; waitlisted: number };
type Row = Sum & { e: MeetEvent; rate: number; swipes: number; fill: number };
const SORTS: [string, string][] = [["interested", "Most ♥ interested"], ["requests", "Most seat requests"], ["rate", "Best interest %"], ["fill", "Fullest first"], ["day", "Soonest first"]];

export function AdminInterest({ cities }: { cities: string[] | null }) {   // null = main admin: every city
  const { adminAll: all, today } = useApp();
  const s = useRpc<Sum[]>("admin_interest_summary");
  const [sort, setSort] = useState("interested"); const [q, setQ] = useState(""); const [when, setWhen] = useState("upcoming"); const [activeOnly, setActiveOnly] = useState(false);
  const [ideaQuery, setIdeaQuery] = useState("");
  const [view,setView]=useState<"plans"|"ideas">("plans");
  const [city, setCity] = useState("");
  const scopedCities = useMemo(() => city && (!cities || cities.includes(city)) ? [city] : cities, [cities, city]);
  const ideaSearch = ideaQuery;
  const showPlans = view === "plans";

  const rows = useMemo(() => {
    const by = new Map((s.data ?? []).map((x) => [x.plan_ref, x]));
    return all.filter((e) => (!scopedCities || scopedCities.includes(e.city)) && (when === "all" || (when === "upcoming" ? e.day >= 0 : e.day < 0))
      && (!q || `${e.title} ${e.area}`.toLowerCase().includes(q.toLowerCase())))
      .map((e): Row => {
        const x = by.get(e.id) ?? { plan_ref: e.id, interested: 0, skipped: 0, requests: 0, approved_seats: 0, waitlisted: 0 };
        const swipes = x.interested + x.skipped;
        return { ...x, e, swipes, rate: swipes ? x.interested / swipes : 0, fill: e.seats ? x.approved_seats / e.seats : 0 };
      })
      .filter((r) => !activeOnly || r.swipes || r.requests)
      .sort((a, b) => sort === "day" ? a.e.date.getTime() - b.e.date.getTime() : (Number(b[sort as keyof Row]) - Number(a[sort as keyof Row])) || a.e.date.getTime() - b.e.date.getTime());
  }, [all, scopedCities, s.data, sort, q, when, activeOnly]);
  const pg = usePaged(rows,10,JSON.stringify([q,sort,when,activeOnly,city]));
  // event types with no date yet that people ♥ in Discover: plan these first
  const ideas = useMemo(() => (s.data ?? []).map((x) => ({ x, i: ideaFromRef(x.plan_ref) }))
    .filter((r) => r.i && (!scopedCities || scopedCities.includes(r.i.city)) && (!ideaSearch || r.i.type.toLowerCase().includes(ideaSearch.toLowerCase())))
    .sort((a, b) => b.x.interested - a.x.interested || a.x.skipped - b.x.skipped), [s.data, scopedCities, ideaSearch]);
  const tot = (k: keyof Sum) => rows.reduce((n, r) => n + Number(r[k]), 0);

  const ideaPg=usePaged(ideas,10,JSON.stringify([ideaSearch,city]));
  return (
    <motion.section className="admin-interest-desk" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="admin-workspace-intro"><h2>What members want</h2><p>See event interest, seat requests and approved seats separately. A like is not a booking.</p></div>
      {showPlans && <div className="dash-cards v3-metrics" style={{ marginBottom: 12 }}>
        {([["interested", "Interested (likes)"], ["requests", "Seat requests"], ["approved_seats", "Approved seats"], ["waitlisted", "Waiting list"]] as [keyof Sum, string][]).map(([k, l]) => (
          <div key={k} className="dash-card"><b>{s.data ? tot(k) : "…"}</b><small>{l}</small></div>
        ))}
      </div>}
      <div className="adm-seg v3-tabs"><button className={view==="plans" ? "on" : ""} aria-pressed={view==="plans"} onClick={()=>setView("plans")}>Event demand</button><button className={view==="ideas" ? "on" : ""} aria-pressed={view==="ideas"} onClick={()=>setView("ideas")}>Ideas from Discover</button></div>
      <div className="sr-filters v3-interest-filters">
        <label><span>Search</span><input className="select" aria-label={showPlans ? "Search plans" : "Search ideas"} placeholder={showPlans ? "Search event name or area…" : "Search ideas…"} value={showPlans ? q : ideaQuery} onChange={(e) => showPlans ? setQ(e.target.value) : setIdeaQuery(e.target.value)} /></label>
        <label><span>City</span><select className="select" aria-label="Interest city" value={city} onChange={e => setCity(e.target.value)}><option value="">All permitted cities</option>{(cities ?? ALL_CITIES).map(c => <option key={c} value={c}>{cityName(c)}</option>)}</select></label>
        {showPlans && <><label><span>Sort by</span><select className="select" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span>When</span><select className="select" aria-label="When" value={when} onChange={(e) => setWhen(e.target.value)}><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="all">All dates</option></select></label></>}
      </div>
      {showPlans && <p className="muted admin-interest-explainer">Counts reflect the current city, date and search filters. Like rate = likes ÷ total swipes.</p>}
      {showPlans && <label className="check" style={{ margin: "0 0 12px" }}><input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} /> Only plans with swipes or requests</label>}
      {view==="ideas" && <><SuggestedIdeas cities={scopedCities} q={ideaSearch} />
      {ideas.length > 0 && <div style={{ marginBottom: 16 }}>
        <h3 style={{ margin: "4px 0 8px", fontSize: 16 }}>✨ Event ideas people want (no date yet)</h3>
        <div className="tbl-wrap"><table className="adm-tbl">
          <thead><tr><th>Event type</th><th>City</th><th>♥ Interested</th><th>✕ Skipped</th></tr></thead>
          <tbody>{ideaPg.items.map(({ x, i }) => <tr key={x.plan_ref}><td>{i!.type}{x.interested>=DEMAND_TARGET&&<small style={{display:"block",color:"#346225"}}>Planning suggestion · {x.interested} votes</small>}</td><td>{cityName(i!.city)}</td><td className={`num ${x.interested >= 10 ? "hot" : ""}`}>{x.interested}</td><td className="num">{x.skipped}</td></tr>)}</tbody>
        </table></div><Pager pg={ideaPg}/>
      </div>}</>}
      {view==="plans" && <>{s.error ? <LoadError label="interest counts" retry={s.reload} /> : !s.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !rows.length ? <Empty>No plans match.</Empty> : (
        <ul className="int-list">{pg.items.map((r) => {
          const pct = r.swipes ? Math.round(r.rate * 100) : null; const fill = Math.round(r.fill * 100);
          return (
            <li key={r.e.id}>
              <div className="int-main"><Link href={eventUrl(r.e)} className="adm-link"><b>{r.e.emoji} {r.e.title}</b></Link>
                <small>{relDay(r.e.date, today)} · {r.e.time} · {r.e.area}, {cityName(r.e.city)}</small></div>
              <div className="int-nums">
                <span className={r.interested >= 10 ? "hot" : ""}><b>{r.interested}</b><small>Interested</small></span>
                <span><b>{r.skipped}</b><small>Skipped</small></span>
                <span><b>{pct == null ? "—" : `${pct}%`}</b><small>Like rate</small></span>
                <span><b>{r.requests}</b><small>Seat requests</small></span>
              </div>
              <div className="int-fill" aria-label={`${r.approved_seats} of ${r.e.seats} seats filled`}><i style={{ width: `${Math.min(100, Math.max(0, fill))}%` }} /><small>{r.approved_seats}/{r.e.seats} approved seats{r.waitlisted ? ` · ${r.waitlisted} waiting` : ""}</small></div>
            </li>
          );
        })}</ul>
      )}
      <Pager pg={pg} /></>}
    </motion.section>
  );
}

