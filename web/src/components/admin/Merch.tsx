"use client";
import { useRef, useState } from "react";
import { useRpc, useCall, fmtDT } from "./shared";
import { merchById } from "@/lib/merch";
const statuses = ["interested", "contacted", "payment_pending", "confirmed", "delivered"];
type Row = {id:number;item:string;colour:string;size:string;member_name:string;phone:string|null;contact_ok:boolean;fulfilment_status:string;created_at:string;total_count:number};
export function AdminMerch() {
  const [page,setPage]=useState(0);
  const query=useRpc<Row[]>("admin_merch_queue",{p_limit:50,p_offset:page*50});
  const call=useCall();
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function change(row:Row, status:string) {
    if(lock.current)return; lock.current=true;setBusy(true);
    try { if(await call("admin_merch_set_status",{p_id:row.id,p_status:status},"Drop status updated")) await query.reload(); }
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="adm-section">
    <h2>Merchandise fulfilment</h2><p className="muted">Interest only — no payment is collected here. Contact members only when they have opted in. Record actual payment and delivery progress manually.</p>
    {query.error && <p role="alert">Couldn't load merchandise. <button className="linkish" onClick={query.reload}>Retry</button></p>}
    {query.loading && <p role="status">Loading drops…</p>}
    {!query.loading && !query.error && !query.data?.length && <p>No interests on this page.</p>}
    <div className="plan-list">{query.data?.map(row=><article className="plan-row" key={row.id}>
      <div><b>{merchById(row.item)?.name ?? row.item}</b><p>{row.colour} · {row.size} · {row.member_name}</p><small>{fmtDT(row.created_at)}</small></div>
      <p>{row.phone ? <a href={`https://wa.me/${row.phone.replace(/^\+/,"")}`} target="_blank" rel="noopener noreferrer">Contact on WhatsApp ↗</a> : row.contact_ok ? "Contact permitted; no available WhatsApp number" : "No contact permission"}</p>
      <label>Status <select className="select" aria-label={`Drop status ${row.id}`} disabled={busy || query.loading} value={row.fulfilment_status} onChange={e=>change(row,e.target.value)}>{statuses.map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}</select></label>
    </article>)}</div>
    <div className="acts"><button className="btn btn-white btn-sm" disabled={!page||query.loading} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="btn btn-white btn-sm" disabled={query.loading || (query.data?.[0]?.total_count??0)<=(page+1)*50} onClick={()=>setPage(p=>p+1)}>Next</button></div>
  </section>;
}
