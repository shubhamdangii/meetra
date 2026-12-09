"use client";
import { useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";
import { usePlanCount } from "@/lib/eventMedia";
import { fmtDT } from "../admin/shared";

type Event = { id: number; plan_ref: string; title: string; starts_at: string; confirmed: number; attended: number; pending: number; seats: number };
type Guest = { request_id: number; display_name: string; full_name: string | null; status: string; party_size: number; response?: "going" | "no_reply" | "cancelled" };
const responseLabels = { going: "I’m in", no_reply: "No reply", cancelled: "Cancelled" };
export function HostGuests({ events, selected, onSelect }: { events: Event[]; selected: string; onSelect: (ref: string)=>void }) {
  const { client } = useAuth();
  const event = events.find(e=>e.plan_ref===selected) ?? events[0];
  const ref = event?.plan_ref;
  const count=usePlanCount(ref??"",!!ref,15000);
  const [result,setResult]=useState<{ref:string; rows:Guest[] | null; error:boolean; pilot?:boolean; attendanceError?:boolean}>();
  const [retry,setRetry]=useState(0);
  const [q,setQ]=useState("");
  const [status,setStatus]=useState("all");
  const [limit,setLimit]=useState(20);
  useEffect(()=>{setQ("");setStatus("all");setLimit(20);},[ref]);
  useEffect(()=>setLimit(20),[q,status]);
  useEffect(()=>{
    if(!client || !ref)return;
    let alive=true;
    setResult({ref,rows:null,error:false});
    let latest = 0;
    const load=async()=>{
      const sequence = ++latest;
      const current = () => alive && sequence === latest;
      try {
        const args = { p_plan_ref: ref };
        const attendance = await client.rpc("plan_attendance_pilot", args);
        if (!current()) return;
        if (Array.isArray(attendance.data)) {
          setResult({ ref, rows: attendance.data as Guest[], error: false, pilot: true });
          return;
        }
        const {data,error}=await client.rpc("host_guest_list",args);
        if(current())setResult({ref,rows:error?null:(data??[]) as Guest[],error:!!error,attendanceError:!!attendance.error});
      } catch {if(current())setResult({ref,rows:null,error:true});}
    };
    void load();
    const timer=setInterval(load,15000);
    return()=>{alive=false;clearInterval(timer);};
  },[client,ref,retry]);
  const current=result?.ref===ref?result:undefined;
  const rows=current?.rows;
  const confirmed=rows?.reduce((n,g)=>n+(g.status==="cancelled"?0:g.party_size),0);
  const attended=rows?.reduce((n,g)=>n+(g.status==="attended"?g.party_size:0),0);
  const filtered=(rows??[]).filter(g=>(status==="all" || status===g.response
    || (status==="attended" && g.status==="attended")
    || (status==="waiting" && g.status==="approved")) && ((g.full_name??g.display_name)+" #"+g.request_id+" #"+String(g.request_id).padStart(5,"0")).toLowerCase().includes(q.toLowerCase().trim()));
  return <section className="hs-guests"><h3>Guest management</h3><p>View confirmed guests and attendance for your own events. Seat approvals remain with the Minglos team.</p>
    {!event ? <p>No approved events yet. Your guest list will appear here.</p> : <>
      <label>Choose an event<select value={ref} onChange={e=>onSelect(e.target.value)}>{events.map(e=><option key={e.id} value={e.plan_ref}>{e.title} · {fmtDT(e.starts_at)}</option>)}</select></label>
      <div className="hs-stats"><div><strong>{confirmed??"—"}/{event.seats}</strong><small>Confirmed seats</small></div><div><strong>{attended??"—"}</strong><small>Checked in</small></div><div><strong>{event.pending}</strong><small>Pending requests</small></div><div><strong>{count?.waitlisted??"—"}</strong><small>Waitlisted</small></div></div>
      {current?.pilot && <div className="hs-stats" aria-label="Attendance responses by seat">
        {Object.entries(responseLabels).map(([response,label]) => <div key={response}><strong>{rows?.reduce((n,g)=>n+(g.response===response?g.party_size:0),0)}</strong><small>{label}</small></div>)}
      </div>}
      {current?.attendanceError && <p role="status">Attendance responses are unavailable. Refresh to retry.</p>}
      <div className="hs-row"><input aria-label="Search guests" placeholder="Name or pass number" value={q} onChange={e=>setQ(e.target.value)}/><select aria-label="Guest status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">{current?.pilot ? "All bookings" : "All confirmed"}</option>{current?.pilot && Object.entries(responseLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}<option value="waiting">Not checked in</option><option value="attended">Checked in</option></select><button className="btn btn-white btn-sm" onClick={()=>setRetry(n=>n+1)}>Refresh</button></div>
      {current?.error ? <p role="alert">Guest list could not load. <button className="pill" onClick={()=>setRetry(n=>n+1)}>Retry</button></p> : !rows ? <p role="status">Loading guests…</p> : !filtered.length ? <p role="status">{rows.length?"No matching guests.":"No confirmed guests yet."}</p> : <ul className="hs-guest-list">{filtered.slice(0,limit).map(g=><li key={g.request_id}><div><b>{g.full_name||g.display_name}</b><small>{g.status==="cancelled"?"Booking":"Pass"} #{g.request_id} · {g.party_size} seat{g.party_size!==1?"s":""}</small></div><span>{g.status==="attended"?"✓ Checked in":g.response?responseLabels[g.response]:"Confirmed"}</span></li>)}</ul>}
      {filtered.length>limit&&<button className="btn btn-white" onClick={()=>setLimit(n=>n+20)}>Show more guests</button>}
    </>}
  </section>;
}
