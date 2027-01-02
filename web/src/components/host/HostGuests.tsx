"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { canApproveSeat, declineReasons, seatReviewMessage, type SeatReviewAvailability } from "@/lib/seatReview";
import { fmtDT } from "../admin/shared";
import { CapacityAction } from "../admin/CapacityAction";

export type HostGuestEvent = { id: number; plan_ref: string; title: string; starts_at: string; ends_at: string; status: string; confirmed: number; attended: number; pending: number; seats: number; price?: number; price_type?: string };
type Guest = { request_id: number; display_name: string; full_name: string | null; status: string; party_size: number; response?: "going" | "no_reply" | "cancelled"; can_review?: boolean; expired?: boolean; paid?: boolean; is_complimentary?: boolean; refund_status?: string | null; icebreaker?: string | null; decided_at?: string | null };
const responseLabels = { going: "I’m in", no_reply: "No reply", cancelled: "Cancelled" };
export function HostGuests({ events, selected, onSelect, onChanged, onSupport, allowCapacityRequest = false }: { events: HostGuestEvent[]; selected: string; onSelect?: (ref: string)=>void; onChanged?: ()=>void; onSupport?: (ref:string)=>void; allowCapacityRequest?: boolean }) {
  const { client, me } = useAuth();
  const event = events.find(e=>e.plan_ref===selected) ?? events[0];
  const ref = event?.plan_ref;
  const { confirm } = useApp();
  const actionLock=useRef(false);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState<{ref:string; text:string} | null>(null);
  const [result,setResult]=useState<{ref:string; uid?:string; rows:Guest[] | null; error:boolean; pilot?:boolean; availability?:SeatReviewAvailability}>();
  const [declineId,setDeclineId]=useState<number|null>(null);
  const [reason,setReason]=useState("");
  const [cancelId,setCancelId]=useState<number|null>(null);
  const [cancelNote,setCancelNote]=useState("");
  const [retry,setRetry]=useState(0);
  const [q,setQ]=useState("");
  const [status,setStatus]=useState("all");
  const [limit,setLimit]=useState(20);
  useEffect(()=>{setQ("");setStatus("all");setLimit(20);setDeclineId(null);setReason("");setCancelId(null);setCancelNote("");},[ref]);
  useEffect(()=>setLimit(20),[q,status]);
  useEffect(()=>{
    if(!client || !ref)return;
    let alive=true;
    setResult(old => old?.ref === ref && old.uid === me?.id ? old : {ref,uid:me?.id,rows:null,error:false});
    let latest = 0;
    const load=async()=>{
      const sequence = ++latest;
      const current = () => alive && sequence === latest;
      try {
        const args = { p_plan_ref: ref };
        const [requestList, capacityResult, complimentaryResult] = await Promise.all([client.rpc("host_seat_requests", args), client.rpc("seat_review_availability", {p_ref:ref}).maybeSingle<SeatReviewAvailability>(), ref==="x1139-bhilwara-20261226"?client.rpc("host_bollytech_complimentary_ids",args):Promise.resolve({data:[],error:null})]);
        const complimentaryIds=new Set((complimentaryResult.data??[]).map(String));
        const guests=((requestList.data??[]) as Guest[]).map(g=>({...g,is_complimentary:complimentaryIds.has(String(g.request_id))}));
        if (!current()) return;
        if(current())setResult({ref,uid:me?.id,rows:requestList.error||complimentaryResult.error?null:guests,error:!!requestList.error||!!complimentaryResult.error,
          availability:capacityResult.error?undefined:capacityResult.data??undefined, pilot:Array.isArray(requestList.data)&&requestList.data.some((g:Guest)=>!!g.response)});
      } catch {if(current())setResult({ref,uid:me?.id,rows:null,error:true});}
    };
    void load();
    const timer=setInterval(load,15000);
    return()=>{alive=false;clearInterval(timer);};
  },[client,ref,retry,me?.id]);
  const current=result?.ref===ref&&result?.uid===me?.id?result:undefined;
  const rows=current?.rows;
  const paidEvent=!!event && (event.price??0)>0 && event.price_type!=="free";
  const held=rows?.reduce((n,g)=>n+(g.status==="approved" && paidEvent && !g.paid && !g.is_complimentary?g.party_size:0),0);
  const confirmed=rows?.reduce((n,g)=>n+(["approved","attended"].includes(g.status)&&(!paidEvent||g.paid||g.is_complimentary)&&!g.refund_status?g.party_size:0),0);
  const attended=rows?.reduce((n,g)=>n+(g.status==="attended"?g.party_size:0),0);
  const filtered=(rows??[]).filter(g=>(status==="all" || status===g.response || status===g.status
    || (status==="attended" && g.status==="attended")
    || (status==="waiting" && g.status==="approved")) && ((g.full_name??g.display_name)+" #"+g.request_id+" #"+String(g.request_id).padStart(5,"0")).toLowerCase().includes(q.toLowerCase().trim()));
  const canCancel = (g:Guest) => allowCapacityRequest && g.status==="approved" && !!event && event.status==="approved" && Date.parse(event.ends_at)>Date.now();
  async function cancelBooking(g:Guest) {
    const note=cancelNote.trim();
    if(!client || !ref || actionLock.current || !canCancel(g) || !note || note.length>500)return;
    actionLock.current=true;setBusy(true);setFeedback(null);
    try {
      if(!(await confirm({title:"Cancel confirmed booking?",body:"The guest will lose access to their pass and receive your note. Their seats will be released. If paid, the Minglos team will review the refund.",danger:true,ok:"Cancel booking"})))return;
      const {data,error}=await client.rpc("host_cancel_approved_booking",{p_id:g.request_id,p_ref:ref,p_party_size:g.party_size,p_note:note});
      if(error || data!=="cancelled") {setFeedback({ref,text:error?.message??"Cancellation could not be confirmed. Refresh and try again."});return;}
      setFeedback({ref,text:"Booking cancelled. The guest has been notified and seats released."});
      setCancelId(null);setCancelNote("");onChanged?.();
    } catch {setFeedback({ref,text:"Could not confirm the cancellation. Refresh before retrying."});}
    finally{actionLock.current=false;setBusy(false);setRetry(n=>n+1);}
  }
  async function decide(g:Guest, decision:"approved"|"declined"|"keep") {
    if(!client || !ref || actionLock.current || !g.can_review || !current?.availability?.review_open || (decision==="approved"&&((g.is_complimentary&&!allowCapacityRequest)||!canApproveSeat(g.status,g.party_size,current.availability))) || (decision==="declined"&&!reason))return;
    actionLock.current=true;setBusy(true);setFeedback(null);
    try{
      if(decision==="declined" && !(await confirm({title:"Decline this booking?",body:"The member will be notified. Any eligible payment refund follows the existing policy.",danger:true,ok:"Decline"})))return;
      const {data,error}=await client.rpc("review_event_seat_request",{p_id:g.request_id,p_ref:ref,p_expected_status:g.status,p_party_size:g.party_size,p_decision:decision,p_reason:decision==="declined"?reason:null}).single<{outcome:string;available_seats:number|null}>();
      if (error) {
        const explanation = /Verify host, venue and event details|Assign an active host/i.test(error.message)
          ? "Approval blocked: the event needs verified host and meeting details. Request an event correction from the Minglos team, then retry."
          : error.message;
        setFeedback({ref,text:explanation});
      } else {
        const outcome = data?.outcome;
        if (!outcome) { setFeedback({ref,text:"The server did not confirm a booking change. Refresh and retry."}); return; }
        const confirmedOutcome = outcome === "approved" || outcome === "declined";
        setFeedback({ref,text:outcome === "approved" && paidEvent && !g.paid && !g.is_complimentary ? "Approved ✓ Seat held; payment pending." : seatReviewMessage(outcome)});
        if (confirmedOutcome) {
          onChanged?.();
          setStatus("all");
          setResult(old => old?.ref === ref && old.rows ? { ...old, rows: old.rows.map(row => row.request_id === g.request_id ? { ...row, status: outcome, can_review: false } : row), availability: old.availability && typeof data?.available_seats === "number" ? { ...old.availability, available_seats: data.available_seats } : old.availability } : old);
        }
        setDeclineId(null);setReason("");
      }
    }catch{setFeedback({ref,text:"Could not confirm the change. Refresh before retrying."});}
    finally{actionLock.current=false;setBusy(false);setRetry(n=>n+1);}
  }
  return <section className="hs-guests"><h3>Guest management</h3><p>Review booking requests and attendance for your assigned events. You and the Minglos team can both approve or decline. For paid events, approval holds a seat; the admin team verifies payment before the entry pass is released. {allowCapacityRequest && "You can also cancel an approved booking before the event ends, provided the guest has not checked in."}</p>
    {!event ? <p>No approved events yet. Your guest list will appear here.</p> : <>
      {onSelect && <label>Choose an event<select value={ref} onChange={e=>onSelect(e.target.value)}>{events.map(e=><option key={e.id} value={e.plan_ref}>{e.title} · {fmtDT(e.starts_at)}</option>)}</select></label>}
      <div className="hs-stats"><div><strong>{confirmed??"—"}/{current?.availability?.capacity??event.seats}</strong><small>Confirmed seats</small></div>{paidEvent&&<div><strong>{held??"—"}</strong><small>Held · unpaid</small></div>}<div><strong>{attended??"—"}</strong><small>Checked in</small></div><div><strong>{rows?.filter(g=>g.status==="pending").length??"—"}</strong><small>Pending requests</small></div><div><strong>{rows?.filter(g=>g.status==="waitlisted").length??"—"}</strong><small>Waitlisted</small></div></div>
      {current?.availability ? <p role="status">{current.availability.review_open ? `${current.availability.available_seats} seats available · Waitlisted guests move in queue order.` : "Booking review is closed."}</p> : rows && <p role="status">Availability unavailable. Refresh before reviewing requests.</p>}
      {allowCapacityRequest && current?.availability?.review_open && ref && event && Date.parse(event.starts_at)>Date.now() && <CapacityAction key={ref} planRef={ref} capacity={current.availability.capacity} host onChanged={()=>setRetry(n=>n+1)} />}
      {current?.pilot && <div className="hs-stats" aria-label="Attendance responses by seat">
        {Object.entries(responseLabels).map(([response,label]) => <div key={response}><strong>{rows?.reduce((n,g)=>n+(g.response===response?g.party_size:0),0)}</strong><small>{label}</small></div>)}
      </div>}
      <div className="hs-row"><input aria-label="Search guests" placeholder="Name or pass number" value={q} onChange={e=>setQ(e.target.value)}/><select aria-label="Guest status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All bookings</option>{current?.pilot && Object.entries(responseLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}<option value="pending">Pending</option><option value="waitlisted">Waitlisted</option><option value="declined">Declined</option>{!current?.pilot && <option value="cancelled">Cancelled</option>}<option value="waiting">Not checked in</option><option value="attended">Checked in</option></select><button type="button" className="btn btn-white btn-sm" onClick={()=>setRetry(n=>n+1)}>Refresh</button></div>
      {feedback?.ref===ref && <div role="status"><p>{feedback.text}</p>{onSupport && feedback.text.startsWith("Approval blocked:") && <button type="button" className="btn btn-white btn-sm" onClick={()=>ref && onSupport(ref)}>Request event correction</button>}</div>}
      {current?.error ? <p role="alert">Guest list could not load. <button type="button" className="pill" onClick={()=>setRetry(n=>n+1)}>Retry</button></p> : !rows ? <p role="status">Loading guests…</p> : !filtered.length ? <p role="status">{rows.length?"No matching guests.":"No requests yet."}</p> : <ul className="hs-guest-list">{filtered.slice(0,limit).map(g=><li key={g.request_id}><div><b>{g.full_name||g.display_name}</b><small>{["approved","attended"].includes(g.status)&&(!paidEvent||g.paid||g.is_complimentary)?"Pass":"Booking"} #{g.request_id} · {g.party_size} seat{g.party_size!==1?"s":""}</small></div><span>{g.status==="attended"?"✓ Checked in":g.expired?"Expired":g.status==="approved"&&paidEvent&&!g.paid&&!g.is_complimentary?"Held · payment pending":g.response&&g.status==="approved"?"Confirmed · "+responseLabels[g.response]:({pending:"Pending",waitlisted:"Waitlisted",approved:"Approved",declined:"Declined",cancelled:"Cancelled"}[g.status]??g.status)}</span><div className="hs-review-details">{g.icebreaker && <small>{g.icebreaker}</small>}{g.is_complimentary && <small>{g.status==="pending"?"Creator request · Approval required · ₹0":"Complimentary creator pass · ₹0"}</small>}{g.paid && <small>Payment received{g.refund_status ? " · Refund: "+g.refund_status:""}</small>}{g.decided_at && <small>Reviewed {fmtDT(g.decided_at)}</small>}{g.can_review && current?.availability?.review_open && <><div className="hs-review-actions">
        {g.status==="waitlisted" ? <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={()=>decide(g,"keep")}>Keep on waitlist</button> : <button type="button" className="btn btn-ink btn-sm" disabled={busy||(g.is_complimentary&&!allowCapacityRequest)||!canApproveSeat(g.status,g.party_size,current.availability)} onClick={()=>decide(g,"approved")}>Approve</button>}
        <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>{setDeclineId(g.request_id);setReason("");}}>Decline</button></div>
        {g.status==="waitlisted"&&<small>Waiting for enough seats and earlier requests. No action needed.</small>}
        {declineId===g.request_id&&<div><label>Decline reason (internal)<select value={reason} onChange={e=>setReason(e.target.value)}><option value="">Choose a reason</option>{declineReasons.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button type="button" className="btn btn-white btn-sm" disabled={busy||!reason} onClick={()=>decide(g,"declined")}>Confirm decline</button> <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>setDeclineId(null)}>Cancel</button></div>}</>}{canCancel(g)&&<div className="hs-review-actions" style={{flexWrap:"wrap"}}>
        {cancelId!==g.request_id ? <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>{setCancelId(g.request_id);setCancelNote("");setDeclineId(null);}}>Cancel booking</button> : <div style={{width:"100%",minWidth:0}}>
          <label htmlFor={`cancel-note-${g.request_id}`}>Reason for cancellation (shared with guest)</label>
          <textarea id={`cancel-note-${g.request_id}`} rows={3} maxLength={500} disabled={busy} value={cancelNote} onChange={e=>setCancelNote(e.target.value)} placeholder="Explain why the booking is being cancelled." style={{width:"100%",boxSizing:"border-box",resize:"vertical"}} />
          <small>{cancelNote.length}/500 characters</small>
          <div className="hs-review-actions"><button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>{setCancelId(null);setCancelNote("");}}>Keep booking</button><button type="button" className="btn btn-ink btn-sm" disabled={busy||!cancelNote.trim()} onClick={()=>cancelBooking(g)}>Confirm cancellation</button></div>
        </div>}
      </div>}</div></li>)}</ul>}
      {filtered.length>limit&&<button type="button" className="btn btn-white" onClick={()=>setLimit(n=>n+20)}>Show more guests</button>}
    </>}
  </section>;
}
