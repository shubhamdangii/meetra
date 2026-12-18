"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../AuthProvider";
import { cityName, fmtDT, LoadError, useCall, useRpc } from "./shared";
import "./city-operations.css";

type EventSummary = { plan_ref:string; title:string; city_slug:string; starts_at:string; ends_at:string; seats:number; pending:number; waitlisted:number; reserved:number };
type Activity = { at:string; city_slug:string; title:string; action:string };
type Escalation = { id:number; city_slug:string; category:string; message:string; created_at:string };
export type CityOperationsData = { pending:number; waitlisted:number; host_applications:number; host_calls:number; check_ins_today:number; checked_in_today:number; upcoming_total:number; upcoming:EventSummary[]; activity:Activity[]; escalations:Escalation[] };
type Destination = "requests" | "hosts" | "door";
const categories = { booking:"Seat request / booking", event:"Event or venue", host:"Host application", "check-in":"Door check-in", other:"Other" } as const;

export function useCityOperations(enabled:boolean, city?:string) {
  const query = useRpc<CityOperationsData>("city_admin_operations", { p_city:city || null }, enabled);
  const reload = query.reload;
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { if (!document.hidden) void reload(); };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("city-operations-changed",refresh);
    window.addEventListener("host-applications-changed",refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("city-operations-changed",refresh);
      window.removeEventListener("host-applications-changed",refresh);
    };
  },[enabled,reload]);
  return query;
}

export function CityOperations({ all, cities, navigate }: { all:ReturnType<typeof useCityOperations>; cities:string[]; navigate:(tab:Destination)=>void }) {
  const { me } = useAuth();
  const [filter,setFilter] = useState("");
  const city = cities.includes(filter) ? filter : "";
  const scoped = useCityOperations(!!city,city);
  const q = city ? scoped : all;
  const data = q.data;
  return <div className="city-ops">
    <div className="city-ops-toolbar">
      {cities.length > 1 && <label>City<select aria-label="City" value={city} onChange={e=>setFilter(e.target.value)}><option value="">Assigned cities</option>{cities.map(c=><option key={c} value={c}>{cityName(c)}</option>)}</select></label>}
      <button type="button" className="btn btn-white btn-sm" onClick={()=>void q.reload()} disabled={q.loading}> {q.loading ? "Refreshing…" : "Refresh dashboard"}</button>
    </div>
    {q.error ? <LoadError label="your city dashboard" retry={q.reload}/> : !data ? <div className="city-ops-panel" role="status">Loading city operations…</div> : <>
      <div className="city-ops-metrics" aria-label="Pending tasks">
        <button type="button" onClick={()=>navigate("requests")}><span>Seat requests to review</span><strong>{data.pending}</strong><small>{data.waitlisted} waitlisted · View requests →</small></button>
        <button type="button" onClick={()=>navigate("hosts")}><span>Host applications to review</span><strong>{data.host_applications}</strong><small>{data.host_calls} call-stage · View applications →</small></button>
        <button type="button" onClick={()=>navigate("door")}><span>Check-ins due today</span><strong>{data.check_ins_today}</strong><small>{data.checked_in_today} checked in · Open check-in →</small></button>
      </div>
      <div className="city-ops-columns">
        <section className="city-ops-panel" aria-label="Upcoming events">
          <div className="city-ops-heading"><h2>Live & upcoming events</h2><span className="city-ops-pill">Read only</span></div>
          <p className="city-ops-muted">{data.upcoming_total > 20 ? "Showing next 20 of " : ""}{data.upcoming_total} published events · IST</p>
          {data.upcoming.length ? <ul className="city-ops-list">{data.upcoming.map(e=><li key={e.plan_ref}>
            <strong>{e.title}</strong><small>{cityName(e.city_slug)} · {fmtDT(e.starts_at)}{e.ends_at ? " – "+fmtDT(e.ends_at) : ""}</small>
            <div className="city-ops-event-counts"><span>{e.reserved}/{e.seats} reserved</span><span>{Math.max(0,e.seats-e.reserved)} seats left</span><span>{e.pending} pending</span></div>
          </li>)}</ul> : <p className="city-ops-empty">No live or upcoming published events in this scope.</p>}
        </section>
        <section className="city-ops-panel" aria-label="Recent activity">
          <div className="city-ops-heading"><h2>Recent city activity</h2></div>
          <p className="city-ops-muted">Latest 20 booking decisions and host application updates · last 30 days</p>
          {data.activity.length ? <ul className="city-ops-list">{data.activity.map((a,i)=><li key={a.at+"-"+i}><strong>{a.action}</strong><span>{a.title}</span><small>{cityName(a.city_slug)} · {fmtDT(a.at)}</small></li>)}</ul> : <p className="city-ops-empty">No recent activity in this scope.</p>}
        </section>
      </div>
    </>}
    {!q.error && data && <Escalate key={me?.id+"-"+city} cities={cities} selected={city} entries={data.escalations} reload={()=>{void q.reload(); if(city)void all.reload();}}/>}
  </div>;
}

function Escalate({cities,selected,entries,reload}:{cities:string[];selected:string;entries:Escalation[];reload:()=>void}) {
  const call = useCall();
  const [choice,setChoice] = useState("");
  const city = cities.includes(choice) ? choice : selected || cities[0] || "";
  const [category,setCategory] = useState<keyof typeof categories>("booking");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState("");
  const lock = useRef(false);
  async function submit(e:React.FormEvent) {
    e.preventDefault();
    if(lock.current || !city || message.trim().length<10 || message.trim().length>500)return;
    lock.current=true;setBusy(true);setFeedback("");
    try {
      const result=await call<{id:number;duplicate:boolean}>("city_admin_escalate",{p_city:city,p_category:category,p_message:message.trim()});
      if(result){setFeedback(result.duplicate ? "Already sent. Escalation #"+result.id : "Sent to Main Admin · #"+result.id);setMessage("");reload();}
      else setFeedback("Could not confirm sending. Retry safely with the same message.");
    } finally {lock.current=false;setBusy(false);}
  }
  return <section className="city-ops-panel city-ops-escalation">
    <div className="city-ops-heading"><h2>Escalate to Main Admin</h2></div>
    <p className="city-ops-muted">Send an issue that needs Main Admin attention. Do not include contact details, payment details or passwords.</p>
    <form onSubmit={submit}>
      <div className="city-ops-form-row">
        <label>Assigned city<select required value={city} disabled={busy} onChange={e=>setChoice(e.target.value)}>{cities.map(c=><option key={c} value={c}>{cityName(c)}</option>)}</select></label>
        <label>Issue category<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value as keyof typeof categories)}>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      </div>
      <label>Issue summary<textarea required rows={3} minLength={10} maxLength={500} value={message} disabled={busy} onChange={e=>setMessage(e.target.value)} placeholder="Briefly explain what needs attention." /></label>
      <div className="city-ops-submit"><small>{message.trim().length}/500 characters · minimum 10</small><button type="submit" className="btn btn-ink btn-sm" disabled={busy || !city || message.trim().length<10}>{busy?"Sending…":"Send escalation"}</button></div>
      {feedback && <p role="status" className="city-ops-feedback">{feedback}</p>}
    </form>
    <h3>Your recent escalations</h3>
    {entries.length ? <ul className="city-ops-list">{entries.map(s=><li key={s.id}><strong>#{s.id} · {categories[s.category as keyof typeof categories] || s.category}</strong><span>{s.message}</span><small>{cityName(s.city_slug)} · {fmtDT(s.created_at)} · Sent to Main Admin</small></li>)}</ul> : <p className="city-ops-empty">No escalations sent in this scope.</p>}
  </section>;
}
