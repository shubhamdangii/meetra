"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { whatsappDraftLink } from "@/lib/whatsapp-draft";
import { useAuth } from "./AuthProvider";
import { stagingBollytechUpiUri } from "@/lib/staging-bollytech-upi";
import styles from "./ManualSeatPayment.module.css";

type Snapshot = {
  state: "awaiting_instructions" | "ready" | "instructions_shared" | "reported" | "unmatched" | "confirmed" | "closed" | "refund_due" | "refunded";
  paise: number; available: boolean; prepared?: boolean; deadline?: string; warning?: string | null;
  sent_at?: string | null; reported_at?: string | null; email?: string | null; refund_due?:boolean;
};
type Admin = { phone: string | null; title: string; };
const amountLabel = (paise:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(paise/100);
const referenceOK=(v:string)=>/^[A-Za-z0-9]{10,32}$/.test(v.trim());

export function ManualSeatPayment({ id, admin, onConfirmed, onRefunded }: { id:number; admin?:Admin; onConfirmed?:()=>void; onRefunded?:()=>void }) {
  const {client,me}=useAuth();
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [ref,setRef]=useState("");
  const [matched,setMatched]=useState(false);
  const [stageQr,setStageQr]=useState<{id:number;uri:string;image:string;vpa:string}|null>(null);
  const [showStageQr,setShowStageQr]=useState(false);
  const locked=useRef(false);
  const generation=useRef(0);
  const confirmed=useRef(onConfirmed);confirmed.current=onConfirmed;
  const staff=!!admin;
  const load=useCallback(async ()=>{
    if(!client||locked.current)return;
    const mine=++generation.current;
    try{
      const {data,error}=await client.rpc("manual_seat_payment",{p_id:id,p_action:staff?"read_admin":"read"});
      if(mine!==generation.current)return;
      if(error||!data)throw new Error(error?.message??"Unavailable");
      const next=data as Snapshot;
      setSnapshot(next);setError("");
      if(next.state==="confirmed")confirmed.current?.();
    }catch{if(mine===generation.current)setError("Payment details could not be loaded. Refresh or contact Minglos; do not pay again.");}
  },[client,id,staff]);
  useEffect(()=>{
    ++generation.current;setSnapshot(null);setError("");setNotice("");setRef("");setMatched(false);setStageQr(null);setShowStageQr(false);locked.current=false;setBusy(false);
    void load();
    const timer=window.setInterval(()=>{if(!document.hidden)void load();},20000);
    return()=>{++generation.current;window.clearInterval(timer);};
  },[load,me?.id]);

  const qrEligible = IS_STAGING && !staff && snapshot?.available && snapshot.prepared && !snapshot.reported_at && snapshot.paise === 100 && (snapshot.state==="ready" || snapshot.state==="instructions_shared");
  useEffect(()=>{
    let active=true;
    setStageQr(null);setShowStageQr(false);
    if(!qrEligible || !client || !me?.id) return;
    void (async()=>{
      try {
        const {data,error}=await client.rpc("staging_bollytech_payment_target",{p_id:id});
        if(error || !active)return;
        const uri=stagingBollytechUpiUri(data,id);if(!uri)return;
        const qr=await import("qrcode");
        const image=await qr.toDataURL(uri,{width:280,margin:4,errorCorrectionLevel:"M"});
        if(active)setStageQr({id,uri,image,vpa:data.vpa});
      } catch { /* Existing approved-payment support instructions remain available. */ }
    })();
    return ()=>{active=false;};
  },[client,id,me?.id,qrEligible]);
  const visibleStageQr = qrEligible && stageQr?.id===id ? stageQr : null;

  async function action(kind:"prepare"|"sent"|"report"|"confirm"|"unmatched"|"refund"){
    if(!client||locked.current||!snapshot||(kind==="refund"?!snapshot.refund_due:!snapshot.available))return;
    if((kind==="confirm"||kind==="refund")&&(!matched||!referenceOK(ref)))return;
    locked.current=true;setBusy(true);setError("");setNotice("");
    const mine=++generation.current;
    try{
      const {data,error}=await client.rpc("manual_seat_payment",{
        p_id:id,p_action:kind,...((kind==="confirm"||kind==="refund")?{p_reference:ref.trim(),p_paise:snapshot.paise}:{})
      });
      if(mine!==generation.current)return;
      if(error||!data)throw new Error(error?.message??"Could not save payment status");
      setSnapshot(data as Snapshot);
      if(kind==="confirm"){setNotice("Payment verified. Seat confirmed and pass unlocked.");confirmed.current?.();}
      else if(kind==="refund"){setNotice("Actual refund recorded. No transfer was initiated by Minglos.");onRefunded?.();}
      else if(kind==="sent")setNotice("Marked as manually shared. Delivery is not tracked.");
      else if(kind==="report")setNotice("Payment reported. No transaction number is needed from you.");
    }catch(e){if(mine===generation.current)setError((e as Error).message);}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }

  const amount=snapshot?amountLabel(snapshot.paise):"";
  const deadline=snapshot?.deadline?new Date(snapshot.deadline).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true}):"";
  const plans=CONFIG.siteUrl.replace(/\/$/,"")+"/saved/";
  const draft=admin&&snapshot?[
    `Hi! Team Minglos here. Your seat request for ${admin.title.replace(/\s+/g," ").trim()} is approved (booking #${id}).`,
    `Amount due: ${amount}${deadline?` · Pay before ${deadline} IST`:""}.`,
    "Please pay only using the official merchant QR attached by our team. Check the recipient and amount. If you already paid, do not pay again.",
    "You do not need to enter a transaction number. Reply if you need help; we will verify bank credit and confirm your seat.",
    `Your entry pass will unlock after verification: ${plans}`
  ].join("\n\n"):"";
  const phone=admin?.phone;
  async function copyDraft(){
    try{await navigator.clipboard.writeText(draft);setNotice("Payment message copied. Attach the official merchant QR and send it yourself.");}
    catch{setNotice("Copy the message from the draft below.");}
  }
  return <section className={styles.panel} aria-label={staff?"Manual UPI payment": "Payment and confirmation"}>
    {IS_STAGING&&<small className={styles.test}>{visibleStageQr?"STAGING · Authorized ₹1 payment test only. No real event admission.":"STAGING · Test only. Do not send real money."}</small>}
    <h3>{staff?"Payment & final confirmation":"Payment and seat confirmation"}</h3>
    {!snapshot&&!error&&<p role="status">Checking payment details…</p>}
    {snapshot&&<>
      <div className={styles.summary}><span>Booking #{id}</span><strong>{amount}</strong></div>
      {snapshot.state==="confirmed"?<p role="status"><strong>Payment verified · Seat confirmed</strong> — your entry pass is ready.</p>:snapshot.state==="refunded"?<p role="status">Refund recorded — check the bank account.</p>:snapshot.state==="refund_due"?<><p role="status">Manual refund requires review. Transfer the eligible refund outside Minglos, then record the actual bank debit; this action does not send money.</p>{staff&&<div className={styles.verify}><label>Actual refund transaction reference<input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off"/></label><label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I verified the actual returned amount of {amount}.</label><button type="button" className="btn btn-ink" disabled={busy||!matched||!referenceOK(ref)} onClick={()=>void action("refund")}>Record completed refund</button></div>}</>:snapshot.state==="closed"?<p role="status">This booking is closed. Contact Minglos for payment reconciliation; do not pay again.</p>:<>
        {snapshot.warning&&<p role="status">{snapshot.warning}</p>}
        {deadline&&snapshot.available&&<small>Payment deadline: {deadline} IST</small>}
        {!staff?<>
          {snapshot.state==="unmatched"?<p role="status"><strong>Payment needs review.</strong> Do not pay again. Contact Minglos if you have already paid.</p>
          :snapshot.reported_at?<p role="status"><strong>Payment reported.</strong> We will verify the bank credit. Your pass will unlock after confirmation. Nothing else to fill in.</p>
          :<>{visibleStageQr?<div className={styles.stageQr}>
            <button className="btn btn-ink btn-sm" type="button" onClick={()=>setShowStageQr(v=>!v)} aria-expanded={showStageQr}>{showStageQr?"Hide QR":"Pay Here · ₹1"}</button>
            {showStageQr&&<div className={styles.stageQrBody}>
              <img src={visibleStageQr.image} alt="BollyTech staging ₹1 UPI payment QR" width={280} height={280}/>
              <strong>₹1.00</strong><span className={styles.stageVpa}>{visibleStageQr.vpa}</span>
              <a className="btn btn-white btn-sm" href={visibleStageQr.uri}>Open UPI app</a>
              <p>Authorized testers only. Verify the recipient and ₹1 amount in your UPI app before paying. Do not pay twice. This is not a real event ticket.</p>
            </div>}
          </div>:<p>{snapshot.sent_at?"The team marked your payment instructions as shared. Check WhatsApp or email.":"The Minglos team will share the official QR on WhatsApp or email after approval."} Pay only once and only to the verified merchant.</p>}
          {snapshot.available&&snapshot.prepared&&<button className="btn btn-ink btn-sm" type="button" disabled={busy} onClick={()=>void action("report")}>{busy?"Saving…":"I've paid (optional)"}</button>}
          <small>No transaction number or screenshot upload is required here. The team verifies your payment and confirms your seat.</small></>}
        </>:<>
          <p>{snapshot.state==="unmatched"?"Credit not matched yet — keep the booking unconfirmed.":snapshot.reported_at?"Guest reported payment — verify the actual credit before confirming.":snapshot.sent_at?"Instructions marked shared · awaiting verified payment.":"Share the payment QR with this guest; their pass stays locked."}</p>
          {snapshot.available&&!snapshot.prepared&&<button className="btn btn-ink btn-sm" type="button" disabled={busy} onClick={()=>void action("prepare")}>Prepare payment message</button>}
          {snapshot.available&&snapshot.prepared&&<>
            <div className={styles.actions}>
              {phone?<a className="btn btn-ink btn-sm" href={whatsappDraftLink(draft,phone)} target="_blank" rel="noopener noreferrer">Open WhatsApp payment message</a>:<small>No valid WhatsApp number.</small>}
              {snapshot.email&&<a className="btn btn-white btn-sm" href={`mailto:${encodeURIComponent(snapshot.email)}?subject=${encodeURIComponent("Minglos payment instructions • #"+id)}&body=${encodeURIComponent(draft)}`}>Open email draft</a>}
              <button className="btn btn-white btn-sm" type="button" onClick={()=>void copyDraft()}>Copy payment message</button>
              {!snapshot.sent_at&&<button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>void action("sent")}>Mark instructions shared</button>}
            </div>
            <small>Attach the official merchant QR in WhatsApp or email, review the recipient and tap Send. Opening or copying a draft does not send it.</small>
            <details><summary>View message draft</summary><p className={styles.draft}>{draft}</p></details>
            <div className={styles.verify}>
              <strong>Verify bank credit &amp; confirm seat</strong>
              <p>Check the merchant bank statement for this booking. A report or screenshot is not proof of credit. If two transfers have the same amount, match the payer and reference before confirming.</p>
              <label>Bank transaction reference (admin only)
                <input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off" placeholder="Actual UPI / bank reference"/></label>
              <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I matched this booking to actual credit of {amount} in the merchant account.</label>
              <button className="btn btn-ink" type="button" disabled={busy||!matched||!referenceOK(ref)} onClick={()=>void action("confirm")}>{busy?"Saving…":"Verify payment & confirm seat"}</button>
              {snapshot.reported_at&&snapshot.state!=="unmatched"&&<button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>void action("unmatched")}>Credit not matched yet</button>}
            </div>
          </>}
        </>}
      </>}
    </>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
    {(error||snapshot?.state!=="confirmed")&&<button type="button" className="linkish" disabled={busy} onClick={()=>void load()}>Refresh payment status</button>}
  </section>;
}
