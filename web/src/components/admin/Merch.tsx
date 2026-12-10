"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRpc, useCall, fmtDT, Modal } from "./shared";
import { MERCH, merchById } from "@/lib/merch";
import "./merch-admin.css";

const STAGES = [
  { id: "interested", label: "Interested", detail: "Member has expressed interest; no order or payment confirmed." },
  { id: "contacted", label: "Contacted", detail: "Record only after you have actually contacted the member." },
  { id: "payment_pending", label: "Payment pending", detail: "Payment instructions have been shared; payment has not been verified." },
  { id: "confirmed", label: "Confirmed", detail: "Record only after verifying the actual payment or agreed fulfilment." },
  { id: "delivered", label: "Delivered", detail: "Record only after the item has been handed over or delivered." },
] as const;
type Row = { id:number; item:string; colour:string; size:string; member_name:string; phone:string|null; contact_ok:boolean; fulfilment_status:string; created_at:string; total_count:number };
const PAGE_SIZE = 50;
const statusLabel = (status:string) => STAGES.find(s => s.id === status)?.label ?? status.replaceAll("_", " ");
const canContact = (r:Row) => r.contact_ok && /^\+?[1-9]\d{7,14}$/.test(r.phone ?? "");
const phoneLink = (r:Row) => `https://wa.me/${r.phone?.replace(/^\+/, "")}`;

function Status({ value }: { value:string }) {
  return <span className="ma-status" data-stage={value}><span aria-hidden="true" />{statusLabel(value)}</span>;
}
function Product({ row }: {row:Row}) {
  const item=merchById(row.item);
  const colour=item?.colours.find(c=>c.name===row.colour);
  return <div className="ma-product"><span className="ma-product-mark" style={{background:colour?.hex ?? "#e9e6ee",color:colour?.name==="Ink"||colour?.name==="Forest"||colour?.name==="Plum"?"white":"#26213f"}} aria-hidden="true">{item?.code ?? "·"}</span>
    <div><strong>{item?.name ?? row.item}</strong><small>{row.colour} · {row.size}</small></div></div>;
}

export function AdminMerch() {
  const [page,setPage]=useState(0);
  const query=useRpc<Row[]>("admin_merch_queue",{p_limit:PAGE_SIZE,p_offset:page*PAGE_SIZE});
  const call=useCall();
  const [search,setSearch]=useState("");
  const [stage,setStage]=useState("all");
  const [itemFilter,setItemFilter]=useState("all");
  const [contactFilter,setContactFilter]=useState("all");
  const [selected,setSelected]=useState<number|null>(null);
  const [draft,setDraft]=useState("");
  const [busy,setBusy]=useState(false);
  const [saveError,setSaveError]=useState(false);
  const lock=useRef(false);
  const rows=useMemo(()=>query.data ?? [],[query.data]);
  const total = Number(rows[0]?.total_count ?? 0);
  const row=rows.find(r=>r.id===selected);
  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return rows.filter(r=>(stage==="all"||r.fulfilment_status===stage)
      && (itemFilter==="all"||r.item===itemFilter)
      && (contactFilter==="all"||(contactFilter==="available" ? canContact(r) : !canContact(r)))
      && (!q||[r.member_name,r.item,merchById(r.item)?.name,merchById(r.item)?.code,r.colour,r.size,String(r.id)].some(v=>v?.toLowerCase().includes(q))));
  },[rows,search,stage,itemFilter,contactFilter]);
  const hasFilter=!!search.trim()||stage!=="all"||itemFilter!=="all"||contactFilter!=="all";
  // A removed final row should never strand the operator on an empty page.
  useEffect(()=>{if(!query.loading&&!query.error&&query.data&&rows.length===0&&page>0)setPage(p=>Math.max(0,p-1));},[query.loading,query.error,query.data,rows.length,page]);
  function resetFilters(){setSearch("");setStage("all");setItemFilter("all");setContactFilter("all");}
  function open(r:Row){if(busy)return;setSelected(r.id);setDraft(r.fulfilment_status);setSaveError(false);}
  async function save(){
    if(!row||busy||lock.current||query.loading||draft===row.fulfilment_status||!STAGES.some(s=>s.id===draft))return;
    lock.current=true;setBusy(true);setSaveError(false);
    try {
      if(await call("admin_merch_set_status",{p_id:row.id,p_status:draft},"Fulfilment status updated")){
        setSelected(null);await query.reload();
      }else{setSaveError(true);await query.reload();}
    }finally{lock.current=false;setBusy(false);}
  }
  const pageCount=(id:string)=>rows.filter(r=>r.fulfilment_status===id).length;
  return <section className="adm-section ma-workspace" aria-label="Merchandise fulfilment">
    <header className="ma-header">
      <div><span className="ma-kicker">STORE OPERATIONS · DROP 01</span><h2>Merchandise fulfilment</h2><p>Manage member interest, outreach and delivery in one place.</p></div>
      <button type="button" className="btn btn-white btn-sm" disabled={busy||query.loading} onClick={query.reload}>↻ Refresh</button>
    </header>
    <div className="ma-notice"><span aria-hidden="true">ⓘ</span><div><strong>Interest list, not paid orders</strong><p>No payment is collected here. Contact only opted-in members and record actual payment and delivery progress manually.</p></div></div>
    {query.error ? <div className="ma-state" role="alert"><strong>Couldn’t load merchandise</strong><p>Your changes and customer information have not been modified.</p><button className="btn btn-white btn-sm" onClick={query.reload}>Retry</button></div> : <>
      <div className="ma-overview" aria-label="Fulfilment overview">
        <div className="ma-total"><small>Total interests</small><strong>{query.loading&&!query.data?"—":total.toLocaleString("en-IN")}</strong><span>All records</span></div>
        <div className="ma-stages" aria-label="Status counts on this page">
          {STAGES.map(s=><button type="button" key={s.id} className="ma-stage" aria-pressed={stage===s.id} disabled={query.loading||busy} onClick={()=>setStage(stage===s.id?"all":s.id)}><Status value={s.id}/><strong>{query.loading&&!query.data?"—":pageCount(s.id)}</strong></button>)}
        </div>
      </div>
      <div className="ma-panel">
        <div className="ma-panel-head"><div><h3>Fulfilment queue</h3><p className="muted">Newest first · search and filters apply to the current page.</p></div><span className="ma-count">{query.loading?"Loading…":`${filtered.length} shown`}</span></div>
        <div className="ma-filters">
          <label className="ma-search">Search this page<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Member, product, colour or ID" /></label>
          <label>Status<select value={stage} onChange={e=>setStage(e.target.value)} className="select"><option value="all">All statuses</option>{STAGES.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label>Product<select value={itemFilter} onChange={e=>setItemFilter(e.target.value)} className="select"><option value="all">All products</option>{MERCH.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}{[...new Set(rows.filter(r=>!merchById(r.item)).map(r=>r.item))].map(id=><option key={id} value={id}>{id}</option>)}</select></label>
          <label>Contact<select value={contactFilter} onChange={e=>setContactFilter(e.target.value)} className="select"><option value="all">All members</option><option value="available">WhatsApp available</option><option value="unavailable">No WhatsApp available</option></select></label>
          {hasFilter&&<button className="btn btn-white btn-sm ma-clear" onClick={resetFilters}>Clear filters</button>}
        </div>
        {query.loading ? <div className="ma-state" role="status">Loading merchandise interests…</div> : !filtered.length ? <div className="ma-state"><strong>{hasFilter?"No matching interests on this page":"No merchandise interests yet"}</strong><p>{hasFilter?"Try clearing filters or browsing another page.":"New member interest will appear here."}</p>{hasFilter&&<button className="btn btn-white btn-sm" onClick={resetFilters}>Clear filters</button>}</div> :
        <><div className="ma-table-head" aria-hidden="true"><span>Product / variant</span><span>Member / date</span><span>Contact</span><span>Status</span><span>Action</span></div>
        <ul className="ma-list" aria-label="Merchandise interests">{filtered.map(r=><li className="ma-row" key={r.id}>
          <Product row={r}/><div className="ma-member"><strong>{r.member_name}</strong><small>#{r.id} · {fmtDT(r.created_at)}</small></div>
          <div className="ma-contact">{canContact(r)?<span className="ma-consent">Opted in</span>:<span className="ma-muted">{r.contact_ok?"Number unavailable":"No permission"}</span>}</div>
          <div><Status value={r.fulfilment_status}/></div>
          <button type="button" className="btn btn-white btn-sm ma-review" aria-label={`Manage interest ${r.id} for ${r.member_name}`} disabled={busy} onClick={()=>open(r)}>Manage →</button>
        </li>)}</ul></>}
        <nav className="ma-pagination" aria-label="Merchandise pages"><span>{rows.length?`${page*PAGE_SIZE+1}–${page*PAGE_SIZE+rows.length} of ${total}`:"0 records"}</span><div><button className="btn btn-white btn-sm" disabled={!page||query.loading||busy} onClick={()=>{setSelected(null);setPage(p=>p-1);}}>Previous</button><span>Page {page+1}</span><button className="btn btn-white btn-sm" disabled={query.loading||busy||total<=(page+1)*PAGE_SIZE} onClick={()=>{setSelected(null);setPage(p=>p+1);}}>Next</button></div></nav>
      </div>
    </>}
    <Modal open={!!row} onClose={()=>{if(!busy)setSelected(null);}} title="Manage merchandise interest" drawer>
      {row&&<div className="ma-detail">
        <Product row={row}/><dl><div><dt>Member</dt><dd>{row.member_name}</dd></div><div><dt>Interest ID</dt><dd>#{row.id}</dd></div><div><dt>Registered</dt><dd>{fmtDT(row.created_at)}</dd></div><div><dt>Current status</dt><dd><Status value={row.fulfilment_status}/></dd></div></dl>
        <div className="ma-detail-contact"><h3>Contact permission</h3>{canContact(row)?<><p>Member opted in and a WhatsApp number is available.</p><a className="btn btn-white btn-sm" href={phoneLink(row)} target="_blank" rel="noopener noreferrer">Open WhatsApp ↗</a></>:<p>{row.contact_ok?"Contact permitted, but no available WhatsApp number.":"No contact permission. Do not contact this member."}</p>}</div>
        <label className="ma-choice">Update status<select className="select" aria-label="New fulfilment status" disabled={busy||query.loading} value={draft} onChange={e=>{setDraft(e.target.value);setSaveError(false);}}>{STAGES.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        <p className="ma-stage-help">{STAGES.find(s=>s.id===draft)?.detail}</p>
        {saveError&&<p role="alert" className="form-msg err">Couldn’t confirm the update. Current status has been refreshed; retry if needed.</p>}
        <div className="ma-detail-actions"><button className="btn btn-white" onClick={()=>setSelected(null)} disabled={busy}>Cancel</button><button className="btn btn-ink" disabled={busy||query.loading||draft===row.fulfilment_status} onClick={save}>{busy?"Saving…":"Save status"}</button></div>
      </div>}
    </Modal>
  </section>;
}
