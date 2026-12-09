"use client";
import { useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";
import { usePlanCount } from "@/lib/eventMedia";
import { fmtDT } from "../admin/shared";

type Event = { id: number; plan_ref: string; title: string; starts_at: string; confirmed: number; attended: number; pending: number; seats: number };
type Guest = { request_id: number; display_name: string; full_name: string | null; status: string; party_size: number };
export function HostGuests({ events, selected, onSelect }: { events: Event[]; selected: string; onSelect: (ref: string)=>void }) {
  const { client } = useAuth();
  const event = events.find(e=>e.plan_ref===selected) ?? events[0];
  const ref = event?.plan_ref;
  const count=usePlanCount(ref??"",!!ref,15000);
  const [result,setResult]=useState<{ref:string; rows:Guest[] | null; error:boolean}>();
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
    const load=async()=>{
      try { const {data,error}=await client.rpc("host_guest_list",{p_plan_ref:ref});
        if(alive)setResult({ref,rows:error?null:(data??[]) as Guest[],error:!!error});
      } catch {if(alive)setResult({ref,rows:null,error:true});}
    };
    void load();
    const timer=setInterval(load,15000);
    return()=>{alive=false;clearInterval(timer);};
  },[client,ref,retry]);
  const current=result?.ref===ref?result:undefined;
  const rows=current?.rows;
  const confirmed=rows?.reduce((n,g)=>n+g.party_size,0);
  const attended=rows?.reduce((n,g)=>n+(g.status==="attended"?g.party_size:0),0);
  const filtered=(rows??[]).filter(g=>(status==="all" || (status==="attended" ? g.status==="attended":g.status!=="attended")) && ((g.full_name??g.display_name)+" #"+g.request_id+" #"+String(g.request_id).padStart(5,"0")).toLowerCase().includes(q.toLowerCase().trim()));
  return <section className="hs-guests"><h3>Guest management</h3><p>View confirmed guests and attendance for your own events. Seat approvals remain with the Minglos team.</p>
    {!event ? <p>No approved events yet. Your guest list will appear here.</p> : <>
      <label>Choose an event<select value={ref} onChange={e=>onSelect(e.target.value)}>{events.map(e=><option key={e.id} value={e.plan_ref}>{e.title} · {fmtDT(e.starts_at)}</option>)}</select></label>
      <div className="hs-stats"><div><strong>{confirmed??"—"}/{event.seats}</strong><small>Confirmed seats</small></div><div><strong>{attended??"—"}</strong><small>Checked in</small></div><div><strong>{event.pending}</strong><small>Pending requests</small></div><div><strong>{count?.waitlisted??"—"}</strong><small>Waitlisted</small></div></div>
      <div className="hs-row"><input aria-label="Search guests" placeholder="Name or pass number" value={q} onChange={e=>setQ(e.target.value)}/><select aria-label="Guest status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All confirmed</option><option value="waiting">Not checked in</option><option value="attended">Checked in</option></select><button className="btn btn-white btn-sm" onClick={()=>setRetry(n=>n+1)}>Refresh</button></div>
      {current?.error ? <p role="alert">Guest list could not load. <button className="pill" onClick={()=>setRetry(n=>n+1)}>Retry</button></p> : !rows ? <p role="status">Loading guests…</p> : !filtered.length ? <p role="status">{rows.length?"No matching guests.":"No confirmed guests yet."}</p> : <ul className="hs-guest-list">{filtered.slice(0,limit).map(g=><li key={g.request_id}><div><b>{g.full_name||g.display_name}</b><small>Pass #{g.request_id} · {g.party_size} seat{g.party_size!==1?"s":""}</small></div><span>{g.status==="attended"?"✓ Checked in":"Confirmed"}</span></li>)}</ul>}
      {filtered.length>limit&&<button className="btn btn-white" onClick={()=>setLimit(n=>n+20)}>Show more guests</button>}
    </>}
  </section>;
}
