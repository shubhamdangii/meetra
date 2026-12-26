"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { whatsappLink } from "@/lib/events";
import { CONFIG } from "@/lib/config";
import { whatsappDraftLink } from "@/lib/whatsapp-draft";
import { useAuth } from "./AuthProvider";
import styles from "./ManualSeatPayment.module.css";
import { BOLLYTECH_TIER, exactRupees } from "@/lib/booking-cancellation";
import { screenPaymentProof } from "@/lib/payment-proof-ocr";

type Snapshot = {
  instant?: boolean; image_review?: boolean; onsite?: boolean; qr_ready?: boolean;
  state: "awaiting_instructions" | "ready" | "instructions_shared" | "reported" | "unmatched" | "confirmed" | "closed" | "refund_due" | "refunded" | "refund_review" | "no_payment" | "proof_rejected" | "no_refund" | "no_refund_due";
  paise: number; available: boolean; prepared?: boolean; deadline?: string; warning?: string | null;
  sent_at?: string | null; reported_at?: string | null; email?: string | null; refund_due?:boolean; refund_deadline?:string|null;
  replacement_available?:boolean; proof_token?:string|null; tier?:typeof BOLLYTECH_TIER|null;
  verified_paise?:number|null; refund_paise?:number|null; deduction_paise?:number|null; deduction_percent?:number|null;
  refund_basis?:string|null; no_credit_reviewed?:boolean; cancelled_at?:string;
};
type Admin = { phone: string | null; title: string; };
const amountLabel = (paise:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(paise/100);
const referenceOK=(v:string)=>/^[A-Za-z0-9]{10,32}$/.test(v.trim());

export async function paymentImage(file?: File): Promise<string> {
  if(!file||file.size>15*1024*1024||!["image/jpeg","image/webp","image/png"].includes(file.type))throw Error();
  const url=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):reject(new Error("Unreadable image"));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
  const img=await new Promise<HTMLImageElement>((resolve,reject)=>{
    const photo=new Image();
    photo.onload=()=>resolve(photo);
    photo.onerror=()=>reject(new Error("Unreadable image"));
    photo.src=url;
  });
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,1440/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);
  const ctx=canvas.getContext("2d");if(!ctx)throw Error();
  ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let encoded="";
  for(const quality of [0.8,0.65,0.5,0.38]){
    encoded=canvas.toDataURL("image/jpeg",quality).split(",")[1];
    if(encoded.length<=426664)break;
  }
  if(!encoded||encoded.length>426664)throw Error();
  return encoded;
}

export function ManualSeatPayment({ id, admin, onConfirmed, onRefunded, onReviewChanged, closedOnly=false }: { id:number; admin?:Admin; onConfirmed?:()=>void; onRefunded?:()=>void; onReviewChanged?:()=>void; closedOnly?:boolean }) {
  const {client,me}=useAuth();
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [holdDeadline,setHoldDeadline]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [ref,setRef]=useState("");
  const [matched,setMatched]=useState(false);
  const [noCredit,setNoCredit]=useState(false);
  const [bankAmount,setBankAmount]=useState("");
  const [bankTime,setBankTime]=useState("");
  const [zeroRefund,setZeroRefund]=useState(false);
  const [proof,setProof]=useState<{photo:string;token:string;submitted:string}|null>(null);
  const [upload,setUpload]=useState(false);
  const [paymentQr,setPaymentQr]=useState<string|null>(null);
  const [rejectionToken,setRejectionToken]=useState<string|null>(null);
  const [selectedProof,setSelectedProof]=useState<string|null>(null);
  const [scanning,setScanning]=useState(false);
  const [proofMessage,setProofMessage]=useState("");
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
      if(next.onsite&&!staff&&!next.sent_at&&!next.reported_at&&next.available){
        const {data:deadline}=await client.rpc("my_booking_hold_deadline",{p_id:id});
        if(mine===generation.current)setHoldDeadline(typeof deadline==="string"?deadline:null);
      }else setHoldDeadline(null);
      if(next.state==="confirmed")confirmed.current?.();
    }catch{if(mine===generation.current)setError("Payment details could not be loaded. Refresh or contact Minglos; do not pay again.");}
  },[client,id,staff]);
  useEffect(()=>{
    setProof(null);setUpload(false);setPaymentQr(null);setRejectionToken(null);setSelectedProof(null);setProofMessage("");setScanning(false);++generation.current;setSnapshot(null);setHoldDeadline(null);setError("");setNotice("");setRef("");setMatched(false);setNoCredit(false);setBankAmount("");setBankTime("");setZeroRefund(false);locked.current=false;setBusy(false);
    void load();
    const timer=window.setInterval(()=>{if(!document.hidden)void load();},20000);
    return()=>{++generation.current;window.clearInterval(timer);};
  },[load,me?.id]);

  // An admin's loaded evidence and attestation belong to one proof version only.
  useEffect(()=>{
    if(staff){setProof(null);setRef("");setMatched(false);setNoCredit(false);setBankAmount("");setBankTime("");setZeroRefund(false);}
  },[staff,snapshot?.state,snapshot?.proof_token,snapshot?.refund_paise,snapshot?.no_credit_reviewed,snapshot?.tier]);

  async function checkScreenshot(file?: File) {
    if (!file || !paymentQr || !snapshot || locked.current) return;
    const mine=++generation.current;
    locked.current=true;setBusy(true);setScanning(true);setSelectedProof(null);setProofMessage("");setError("");
    try {
      const encoded=await paymentImage(file);
      await screenPaymentProof(encoded,paymentQr,snapshot.paise);
      if(mine!==generation.current)return;
      setSelectedProof(encoded);
      setProofMessage("Receipt looks valid · "+Math.ceil(encoded.length*3/4/1024)+" KB");
    } catch(e) {
      if(mine===generation.current)setError(e instanceof Error&&e.message?e.message:"Choose a clear JPEG, PNG or WebP receipt.");
    } finally {
      if(mine===generation.current){locked.current=false;setBusy(false);setScanning(false);}
    }
  }

  async function screenshot(file?:File){
    if(!client||locked.current)return;
    const mine=++generation.current;
    setError("");locked.current=true;setBusy(true);
    try {
      if(staff){
        const {data,error}=await client.rpc("review_seat_proof",{p_id:id});
        if(error||!data?.photo)throw Error();
        if(mine===generation.current){setMatched(false);setProof(data);}
      }else{
        const encoded=snapshot?.onsite?selectedProof:await paymentImage(file);
        if(!encoded)throw Error();
        if(generation.current!==mine)return;
        const replacement=snapshot?.state==="proof_rejected";
        if(replacement&&!rejectionToken)throw Error();
        const {data,error}=await client.rpc(replacement?"bollytech_resubmit_seat_proof":"submit_seat_proof",{p_id:id,p_image:encoded,...(replacement?{p_token:rejectionToken}:{})});
        if(error||!data)throw Error();
        if(mine===generation.current){
          setSnapshot({...data as Snapshot,tier:data.tier??snapshot?.tier});
          setSelectedProof(null);setProofMessage("");
          setPaymentQr(null);setRejectionToken(null);
        }
      }
    }catch{if(mine===generation.current){
      if(!staff&&snapshot?.state==="proof_rejected"){
        setPaymentQr(null);setRejectionToken(null);setSelectedProof(null);setProofMessage("");
        setError("Couldn’t submit the corrected receipt. Reopen the upload and try again, or contact Minglos. Don’t pay again.");
      }else setError(staff?"Couldn’t load proof. Check admin access and refresh.":"Couldn’t save the screenshot. Try a smaller PNG, JPEG or WebP, or contact Minglos. Don’t pay again.");
    }}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }

  async function openPaymentQr(){
    if(!client||locked.current||!snapshot?.available)return;
    const mine=++generation.current;
    locked.current=true;setBusy(true);setError("");
    try{
      const {data,error}=await client.rpc("manual_seat_payment",{p_id:id,p_action:"open_qr"});
      if(error||!data?.image)throw new Error(error?.message??"The payment QR is unavailable. Do not send payment yet.");
      if(mine===generation.current)setPaymentQr("data:image/jpeg;base64,"+data.image);
    }catch(e){if(mine===generation.current)setError((e as Error).message);}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }

  async function openReplacementReceipt(){
    if(!client||locked.current||snapshot?.state!=="proof_rejected"||!snapshot.replacement_available)return;
    const mine=++generation.current;
    locked.current=true;setBusy(true);setError("");setSelectedProof(null);setProofMessage("");setPaymentQr(null);setRejectionToken(null);
    try{
      const {data,error}=await client.rpc("bollytech_replacement_qr",{p_id:id});
      if(error||!data?.image||!data.rejection_token||data.paise!==snapshot.paise)throw new Error(error?.message??"Receipt replacement is unavailable. Contact Minglos; do not pay again.");
      if(mine===generation.current){setPaymentQr("data:image/jpeg;base64,"+data.image);setRejectionToken(data.rejection_token);}
    }catch(e){if(mine===generation.current)setError((e as Error).message);}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }

  async function rejectProof(){
    if(!client||locked.current||!staff||!snapshot?.onsite||snapshot.state==="proof_rejected"||!proof||matched)return;
    const mine=++generation.current;
    locked.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {data,error}=await client.rpc("bollytech_reject_seat_proof",{p_id:id,p_token:proof.token});
      if(error||!data||data.state!=="proof_rejected")throw new Error(error?.message??"Unable to request a corrected receipt");
      if(mine===generation.current){setSnapshot({...data as Snapshot,tier:data.tier??snapshot?.tier});setProof(null);setRef("");setMatched(false);setNotice("Corrected screenshot requested. No payment or refund was confirmed.");}
    }catch(e){if(mine===generation.current)setError((e as Error).message);}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }

  async function action(kind:"review_image"|"prepare"|"sent"|"report"|"confirm"|"unmatched"|"refund"|"confirm_cancelled"|"close_unpaid"){
    if(!client||locked.current||!snapshot)return;
    if(snapshot.tier===BOLLYTECH_TIER&&["confirm","confirm_cancelled","close_unpaid","refund","review_image"].includes(kind))return;
    if(kind==="refund"?!snapshot.refund_due:kind==="confirm_cancelled"||kind==="close_unpaid"?snapshot.state!=="refund_review":!snapshot.available)return;
    if(kind==="close_unpaid"&&!noCredit)return;
    if(kind==="review_image"&&(!matched||!proof))return;
    if((kind==="confirm"||kind==="refund"||kind==="confirm_cancelled")&&(!matched||!referenceOK(ref)))return;
    if(kind==="confirm"&&snapshot.onsite&&(!proof||proof.token!==snapshot.proof_token))return;
    locked.current=true;setBusy(true);setError("");setNotice("");
    const mine=++generation.current;
    try{
      const {data,error}=await client.rpc("manual_seat_payment",{
        p_id:id,p_action:kind==="confirm"&&snapshot.onsite?"confirm_reviewed":kind,...(kind==="review_image"?{p_reference:proof?.token,p_paise:snapshot.paise}:{}),...((kind==="confirm"||kind==="refund"||kind==="confirm_cancelled")?{p_reference:kind==="confirm"&&snapshot.onsite?ref.trim()+":"+proof?.token:ref.trim(),p_paise:snapshot.paise}:{})
      });
      if(mine!==generation.current)return;
      if(error||!data)throw new Error(error?.message??"Could not save payment status");
      setSnapshot({...data as Snapshot,onsite:data.onsite??snapshot.onsite,tier:data.tier??snapshot.tier});
      if(kind==="review_image"){setProof(null);setNotice("Screenshot accepted. Pass released.");confirmed.current?.();}
      else if(kind==="confirm"){setNotice("Payment verified. Seat confirmed and pass unlocked.");confirmed.current?.();}
      else if(kind==="confirm_cancelled"){setMatched(false);setNoCredit(false);setRef("");setProof(null);setNotice("Bank credit verified. Transfer the refund externally before recording it.");}
      else if(kind==="close_unpaid"){setNoCredit(false);setNotice("Review completed: no matching bank credit.");}
      else if(kind==="refund"){setNotice("Actual refund recorded. No transfer was initiated by Minglos.");onRefunded?.();}
      else if(kind==="sent")setNotice("Marked as manually shared. Delivery is not tracked.");
      else if(kind==="report")setNotice("Payment reported. No transaction number is needed from you.");
    }catch(e){if(mine===generation.current)setError((e as Error).message);}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }

  const isTier=snapshot?.tier===BOLLYTECH_TIER;
  const tierClosed=isTier&&!!snapshot?.cancelled_at;
  const actualPaise=/^\d{1,8}(\.\d{1,2})?$/.test(bankAmount.trim())?
    Number(bankAmount.trim().split(".")[0])*100+Number((bankAmount.trim().split(".")[1]??"").padEnd(2,"0")):null;
  // Bank time is entered in IST regardless of device time zone; do not use OCR or review time.
  const actualTime=bankTime&&Number.isFinite(Date.parse(bankTime+"+05:30"))?new Date(bankTime+"+05:30").toISOString():null;
  const proofMatches=!!snapshot&&Object.prototype.hasOwnProperty.call(snapshot,"proof_token")&&
    (snapshot.proof_token===null?!proof:!!proof&&proof.token===snapshot.proof_token);
  const creditReady=matched&&referenceOK(ref)&&actualPaise!==null&&actualPaise>0&&!!actualTime&&proofMatches;
  const returnReady=matched&&referenceOK(ref)&&actualPaise!==null&&actualPaise===snapshot?.refund_paise&&actualPaise>0;
  async function tierAction(kind:"confirm_active"|"confirm_closed"|"close_no_credit"|"record_refund"|"close_no_refund"){
    if(!client||!snapshot||!staff||!isTier||locked.current)return;
    if(kind==="confirm_active"&&(!creditReady||tierClosed||!proof||actualPaise!==snapshot.paise||!snapshot.reported_at))return;
    if(kind==="confirm_closed"&&(!creditReady||!tierClosed||!["refund_review","no_payment"].includes(snapshot.state)))return;
    if(kind==="close_no_credit"&&(!tierClosed||!noCredit||!proofMatches||snapshot.no_credit_reviewed||!["refund_review","no_payment"].includes(snapshot.state)))return;
    if(kind==="record_refund"&&(!tierClosed||snapshot.state!=="refund_due"||!returnReady))return;
    if(kind==="close_no_refund"&&(!tierClosed||snapshot.state!=="no_refund_due"||!zeroRefund))return;
    const mine=++generation.current;
    locked.current=true;setBusy(true);setError("");setNotice("");
    try{
      const credit=kind==="confirm_active"||kind==="confirm_closed";
      const {data,error}=await client.rpc("bollytech_staff_reconcile",{p_id:id,p_action:kind,
        p_reference:credit||kind==="record_refund"?ref.trim():null,
        p_paise:credit||kind==="record_refund"?actualPaise:null,
        p_actual_credit_at:credit?actualTime:null,p_proof_token:credit||kind==="close_no_credit"?snapshot.proof_token:null});
      if(mine!==generation.current)return;
      if(error||data?.tier!==BOLLYTECH_TIER)throw new Error(error?.message??"Could not verify settlement. Refresh before retrying.");
      setSnapshot(data as Snapshot);setProof(null);setMatched(false);setNoCredit(false);setRef("");setBankAmount("");setBankTime("");setZeroRefund(false);
      setNotice(kind==="confirm_active"?"Bank credit verified. Entry pass unlocked.":kind==="record_refund"?"Actual returned amount recorded. No transfer was initiated by Minglos.":kind==="close_no_refund"?"No refund due. No money was transferred.":kind==="close_no_credit"?"Review completed: no matching bank credit.": "Bank credit verified. The booking remains closed.");
      if(kind==="confirm_active")confirmed.current?.();
      else if(kind==="record_refund")onRefunded?.();
      else onReviewChanged?.();
      // Refresh the staff-only token/disposition projection on success.
      locked.current=false;setBusy(false);void load();
    }catch(e){if(mine===generation.current)setError((e as Error).message);}
    finally{if(mine===generation.current){locked.current=false;setBusy(false);}}
  }
  const bankFields=<>
    <label>Actual incoming bank reference<input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off"/></label>
    <label>Actual credited amount (₹)<input inputMode="decimal" value={bankAmount} onChange={e=>{setBankAmount(e.target.value);setMatched(false);}} autoComplete="off"/></label>
    <label>Actual credit date and time (IST)<input type="datetime-local" step="1" value={bankTime} onChange={e=>{setBankTime(e.target.value);setMatched(false);}}/></label>
    <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>{setMatched(e.target.checked);setNoCredit(false);}}/> I checked the receiving bank statement, matched this booking to the actual credit, and verified its amount, reference and time. A screenshot alone is not bank verification.</label>
  </>;
  const amount=snapshot?amountLabel(snapshot.paise):"";
  const deadline=snapshot?.deadline?new Date(snapshot.deadline).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true}):"";
  const refundDeadline=snapshot?.refund_deadline?new Date(snapshot.refund_deadline).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true}):"";
  const plans=CONFIG.siteUrl.replace(/\/$/,"")+"/saved/";
  const draft=admin&&snapshot?[
    `Hi! Team Minglos here. Your seat request for ${admin.title.replace(/\s+/g," ").trim()} is approved (booking #${id}).`,
    `Amount due: ${amount}${deadline?` · Pay before ${deadline} IST`:""}.`,
    "Please pay only using the official merchant QR attached by our team. Check the recipient and amount. If you already paid, do not pay again.",
    "You do not need to enter a transaction number. Reply if you need help; we will review your payment and confirm your seat.",
    `Your entry pass will unlock after verification: ${plans}`
  ].join("\n\n"):"";
  const phone=admin?.phone;
  async function copyDraft(){
    try{await navigator.clipboard.writeText(draft);setNotice("Payment message copied. Attach the official merchant QR and send it yourself.");}
    catch{setNotice("Copy the message from the draft below.");}
  }
  return <section className={`${styles.panel}${snapshot?.onsite&&!staff?" "+styles.onsite:""}`} aria-label={staff?"Manual UPI payment": "Payment and confirmation"}>
    {process.env.NEXT_PUBLIC_APP_ENV === "staging"&&<small className={styles.test}>STAGING · Test only. Do not send real money.</small>}
    {(!snapshot?.onsite||staff)&&<h3>{staff?"Payment & final confirmation":"Payment and seat confirmation"}</h3>}
    {!snapshot&&!error&&<p role="status">Checking payment details…</p>}
    {snapshot&&<>
      <div className={styles.summary}><span>{tierClosed?<small>Original pass total</small>:snapshot.onsite&&!staff?<><small>{snapshot.state==="refund_review"?"Payment to review":snapshot.state==="refund_due"||snapshot.state==="refunded"?"Refund amount":snapshot.reported_at?"Amount reported":"Pass total"}</small></>:<>{staff?"Booking "+id:"Payment total"}</>}</span><strong>{amount}</strong></div>
      {closedOnly&&!tierClosed&&!["refund_review","refund_due","refunded","no_payment","closed"].includes(snapshot.state)?<p role="status">This booking is closed. Contact Minglos if your account was debited. Do not pay again.</p>:tierClosed?<div className={styles.verify}>
        <div role="status">
          <strong>{snapshot.state==="refund_review"?"Cancelled · payment review":snapshot.state==="no_payment"?"Cancelled · no matching credit":snapshot.state==="refunded"?"Cancelled · refund recorded":snapshot.state==="refund_due"?"Cancelled · refund pending":"Cancelled · no refund due"}</strong>
          <p>This booking is closed. No entry pass will be issued. Do not pay again for this booking.</p>
          {snapshot.state==="refund_review"&&<p>The actual bank credit and eligible refund still need verification. We aim to resolve eligible refunds within 24 hours; bank processing may vary.</p>}
          {snapshot.state==="no_payment"&&<p>No matching payment has been recorded. Contact Minglos if your account was debited.</p>}
          {snapshot.verified_paise!=null&&snapshot.deduction_paise!=null&&snapshot.deduction_percent!=null&&snapshot.refund_paise!=null&&<p>Verified payment: {exactRupees(snapshot.verified_paise)}. Deduction: {snapshot.deduction_percent}% ({exactRupees(snapshot.deduction_paise)}). Eligible refund: {exactRupees(snapshot.refund_paise)}.</p>}
          {snapshot.refund_basis==="exception_full_return"&&<p>Late or different credit was verified. The eligible return is the full actual credited amount.</p>}
          {snapshot.state==="refund_due"&&<p>{staff?"Return the exact eligible amount outside Minglos before recording the bank debit.":"We aim to return the eligible amount within 24 hours; bank processing may vary."}</p>}
          {snapshot.state==="refunded"&&<p>Check the bank account you paid from for the recorded return.</p>}
        </div>
        {staff&&["refund_review","no_payment"].includes(snapshot.state)&&<>
          {snapshot.proof_token&&<button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>void screenshot()}>View current payment screenshot</button>}
          {proof&&<img alt="Private payment screenshot" src={"data:image/jpeg;base64,"+proof.photo} style={{width:"100%",height:"auto"}}/>}
          {snapshot.state==="no_payment"&&<small>If bank credit appears later, match the actual transfer to this closed booking before recording it. No pass will be released.</small>}
          {bankFields}
          <button type="button" className="btn btn-ink" disabled={busy||!creditReady} onClick={()=>void tierAction("confirm_closed")}>Verify closed booking credit</button>
          {!snapshot.no_credit_reviewed&&<><label className={styles.check}><input type="checkbox" checked={noCredit} onChange={e=>{setNoCredit(e.target.checked);setMatched(false);}}/> I checked the receiving bank account and found no matching credit for this booking.</label>
            <button type="button" className="btn btn-white" disabled={busy||!noCredit||!proofMatches} onClick={()=>void tierAction("close_no_credit")}>Close review: no payment found</button></>}
        </>}
        {staff&&snapshot.state==="refund_due"&&<>
          <label>Actual refund transaction reference<input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off"/></label>
          <label>Actual amount returned (₹)<input inputMode="decimal" value={bankAmount} onChange={e=>{setBankAmount(e.target.value);setMatched(false);}}/></label>
          <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I verified an actual completed return of the exact eligible refund. This does not transfer money.</label>
          <button type="button" className="btn btn-ink" disabled={busy||!returnReady} onClick={()=>void tierAction("record_refund")}>Record completed refund</button>
        </>}
        {staff&&snapshot.state==="no_refund_due"&&<>
          <label className={styles.check}><input type="checkbox" checked={zeroRefund} onChange={e=>setZeroRefund(e.target.checked)}/> I verified the cancellation decision shows no eligible refund. No transfer will be recorded.</label>
          <button type="button" className="btn btn-ink" disabled={busy||!zeroRefund} onClick={()=>void tierAction("close_no_refund")}>Record no refund due</button>
        </>}
      </div>:snapshot.state==="confirmed"?<p role="status"><strong>Seat confirmed</strong> — your entry pass is ready.</p>
      :snapshot.state==="no_payment"?<p role="status">Booking cancelled. No payment is recorded for this booking. Contact support if your account was debited.</p>
      :snapshot.state==="refund_review"?<>
        <div className={styles.reviewState} role="status"><span className={styles.reviewIcon} aria-hidden="true">↩</span><div><strong>Cancelled · payment review</strong><p>We aim to return any verified payment within 24 hours of cancellation.</p>{refundDeadline&&<small>Target: {refundDeadline} IST</small>}</div></div>
        {staff&&<div className={styles.verify}>
          {snapshot.reported_at&&<button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>void screenshot()}>View submitted screenshot</button>}
          {proof&&<img alt="Private payment screenshot" src={"data:image/jpeg;base64,"+proof.photo} style={{width:"100%",height:"auto"}}/>}
          <label>Incoming bank reference<input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off"/></label>
          <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>{setMatched(e.target.checked);setNoCredit(false);}}/> I matched the actual incoming credit of {amount} to this cancelled booking.</label>
          <button className="btn btn-ink" type="button" disabled={busy||!matched||!referenceOK(ref)} onClick={()=>void action("confirm_cancelled")}>Verify credit &amp; mark refund due</button>
          <label className={styles.check}><input type="checkbox" checked={noCredit} onChange={e=>{setNoCredit(e.target.checked);setMatched(false);}}/> I checked the receiving account and found no matching credit for this booking.</label>
          <button className="btn btn-white" type="button" disabled={busy||!noCredit} onClick={()=>void action("close_unpaid")}>Close review: no payment found</button>
        </div>}
      </>:snapshot.state==="refunded"?<p role="status">Refund recorded — check the bank account.</p>:snapshot.state==="refund_due"?<><p role="status">{staff?"Transfer the eligible refund outside Minglos, then record the actual bank debit. This button does not send money.":snapshot.onsite&&refundDeadline?"Refund pending. Your payment was verified. We aim to return it within 24 hours of cancellation; bank processing may vary.":"Refund pending. The team will arrange your eligible refund. Check Your Plans for updates."}</p>{refundDeadline&&<small>Refund target: {refundDeadline} IST</small>}{staff&&<div className={styles.verify}><label>Actual refund transaction reference<input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off"/></label><label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I verified the actual returned amount of {amount}.</label><button type="button" className="btn btn-ink" disabled={busy||!matched||!referenceOK(ref)} onClick={()=>void action("refund")}>Record completed refund</button></div>}</>:snapshot.state==="closed"?<p role="status">This booking is closed. Contact Minglos for payment reconciliation; do not pay again.</p>:<>
        {isTier&&!staff&&<p>Your accepted refund policy applies to this booking: 0%, 25%, 50% or 75% deduction in successive quarters of the original listing-to-event-start period, and no guest refund once the event starts. Full eligible refund within 60 minutes of verified payment before the event starts, or for organizer cancellation. No charge if unpaid. Check your exact server cancellation quote in Your Plans. Eligible refunds target 24 hours after cancellation, subject to verification and bank processing. Pay only once.</p>}
        {snapshot.warning&&<p role="status">{snapshot.warning}</p>}
        {deadline&&snapshot.available&&!snapshot.reported_at&&<small>Pay by {deadline} IST</small>}
        {!staff?<>
          {snapshot.onsite&&snapshot.state==="proof_rejected"?<>
            <div className={styles.reviewState} role="status"><div><strong>Corrected screenshot needed</strong><p>Do not pay again. Upload a clearer receipt for your existing payment. Your entry QR stays locked until verification.</p></div></div>
            {!snapshot.replacement_available?<p role="status">Receipt replacement is unavailable now. Contact Minglos for payment reconciliation.</p>:(!paymentQr||!rejectionToken)?<button type="button" className={`btn btn-ink ${styles.primary}`} disabled={busy} onClick={()=>void openReplacementReceipt()}>Upload corrected screenshot</button>:<div className={styles.verify}>
              <label>Upload corrected payment screenshot
                <small>Include the amount, recipient and transaction time. Hide unrelated details.</small>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void checkScreenshot(file);}}/>
              </label>
              {scanning&&<p role="status">Reading receipt…</p>}
              {proofMessage&&<p className={styles.proofAccepted} role="status">{proofMessage}</p>}
              <button type="button" className={`btn btn-ink ${styles.primary}`} disabled={busy||!selectedProof} onClick={()=>void screenshot()}>{scanning?"Checking screenshot…":busy&&selectedProof?"Submitting…":"Submit corrected screenshot"}</button>
            </div>}
          </>:snapshot.state==="unmatched"?<p role="status"><strong>Payment needs review.</strong> Do not pay again. Contact Minglos if you have already paid.</p>
          :snapshot.onsite && snapshot.reported_at?<div className={styles.reviewState} role="status"><span className={styles.reviewIcon} aria-hidden="true">✓</span><div><strong>Payment under review</strong><p>Screenshot received. We aim to verify it within 1 hour.</p><small>Your entry QR will unlock in Your Plans. Please don’t pay again.</small></div></div>
          :snapshot.onsite?<>{snapshot.available && snapshot.prepared && snapshot.qr_ready ? <>
            {holdDeadline&&!snapshot.sent_at&&!paymentQr&&<p role="status">Open Pay Here by <strong>{new Date(holdDeadline).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true})} IST</strong> to keep your seat. Unopened unpaid holds expire automatically.</p>}
            <p>Scan the UPI QR, then upload your payment screenshot.</p>
            <button type="button" className={`btn btn-ink ${styles.primary}`} disabled={busy} onClick={()=>void openPaymentQr()}>{paymentQr?"Show payment QR":"Pay Here"}</button>
            {paymentQr && <div className={styles.verify}>
              <div className={styles.qrFrame}><img alt="BollyTech host UPI payment QR" src={paymentQr}/></div>
              <a className="linkish" download="bollytech-payment-qr.jpg" href={paymentQr}>Save QR for your UPI app</a>
              <label>Upload payment screenshot
                <small>Include the amount, recipient and transaction time. Your screenshot is visible to authorized reviewers.</small>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void checkScreenshot(file);}}/>
              </label>
              {scanning&&<p role="status">Reading receipt…</p>}
              {proofMessage&&<p className={styles.proofAccepted} role="status">{proofMessage}</p>}
            </div>}
            <button type="button" className={`btn btn-ink ${styles.primary}`} disabled={busy||!selectedProof||!paymentQr}
              onClick={()=>void screenshot()}>{scanning?"Checking screenshot…":busy&&selectedProof?"Submitting…":"I Have Paid"}</button>
          </> : !snapshot.warning&&<p role="status">Payment QR is being prepared. Refresh here before making any payment.</p>}</>
          :snapshot.instant && snapshot.reported_at?<p role="status"><strong>Screenshot received ✓</strong> We aim to review within one hour. Once approved, find your entry QR in Your Plans. Check email or WhatsApp for updates. Please don’t pay again.</p>
          :snapshot.instant && snapshot.available && snapshot.prepared?<><p>Pay {amount} once using the QR sent by Minglos.</p>
          <div className={styles.actions}><a className="btn btn-ink btn-sm" target="_blank" rel="noopener noreferrer" href={whatsappLink("Please send the payment QR for booking "+id+" · "+amount)}>Get QR on WhatsApp</a>
          <button type="button" className="btn btn-white btn-sm" onClick={()=>setUpload(true)}>I’ve paid</button></div>
          {upload&&<label>Upload payment screenshot
          <small>Show amount, recipient and time. Hide your balance and unrelated details. Only authorized admins can review it. Removed after 14 days.</small>
          <input type="file" style={{width:"100%"}} disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void screenshot(f);}}/>{busy&&<span role="status">Uploading…</span>}</label>}</>
          :snapshot.reported_at?<p role="status"><strong>Payment reported.</strong> We will verify the bank credit. Your pass will unlock after confirmation. Nothing else to fill in.</p>
          :<><p>{snapshot.sent_at?"The team marked your payment instructions as shared. Check WhatsApp or email.":"The Minglos team will share the official QR on WhatsApp or email after approval."} Pay only once and only to the verified merchant.</p>
          {snapshot.available&&snapshot.prepared&&<button className="btn btn-ink btn-sm" type="button" disabled={busy} onClick={()=>void action("report")}>{busy?"Saving…":"I've paid (optional)"}</button>}
          <small>No transaction number or screenshot upload is required here. The team verifies your payment and confirms your seat.</small></>}
        </>:snapshot.onsite?<>
          {!snapshot.qr_ready && <p>Upload the event’s UPI QR in the BollyTech event editor.</p>}
          {snapshot.available&&!snapshot.prepared&&<button className="btn btn-ink btn-sm" type="button" disabled={busy} onClick={()=>void action("prepare")}>Prepare payment</button>}
          {snapshot.state==="proof_rejected"?<p role="status">Corrected screenshot requested. Wait for the guest to submit a replacement. Verify actual bank credit if they cancel.</p>:snapshot.available&&snapshot.reported_at&&<div className={styles.verify}>
            <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>void screenshot()}>View payment screenshot</button>
            {proof&&<>
              <img alt="Private payment screenshot" src={"data:image/jpeg;base64,"+proof.photo} style={{width:"100%",height:"auto"}}/>
              {isTier?<>{bankFields}
                <button type="button" className="btn btn-ink" disabled={busy||!creditReady||actualPaise!==snapshot.paise} onClick={()=>void tierAction("confirm_active")}>Verify payment &amp; release entry QR</button>
              </>:<>              <label>Bank transaction reference (admin only)
                <input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off"/>
              </label>
              <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I checked the screenshot and matched {amount} in the receiving account.</label>
              <button type="button" className="btn btn-ink" disabled={busy||!matched||!referenceOK(ref)||proof.token!==snapshot.proof_token} onClick={()=>void action("confirm")}>Verify payment &amp; release entry QR</button></>}
              <button type="button" className="btn btn-white btn-sm" disabled={busy||matched} onClick={()=>void rejectProof()}>Request corrected screenshot</button>
            </>}
            {snapshot.state!=="unmatched"&&<button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>void action("unmatched")}>Needs follow-up</button>}
          </div>}
          {!snapshot.reported_at&&snapshot.prepared&&<p>Waiting for the guest to submit a payment screenshot.</p>}
        </>:<>
          <p>{snapshot.state==="unmatched"?"Credit not matched yet — keep the booking unconfirmed.":snapshot.reported_at?"Guest reported payment. Review before confirming.":snapshot.sent_at?"Instructions marked shared · awaiting verified payment.":"Share the payment QR with this guest; their pass stays locked."}</p>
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
            {snapshot.instant && snapshot.reported_at ? <div className={styles.verify}>
              <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>void screenshot()}>View payment screenshot</button>
              {proof&&<><small>Submitted {new Date(proof.submitted).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>
              <img alt="Private payment screenshot" src={"data:image/jpeg;base64,"+proof.photo} style={{width:"100%",height:"auto"}}/>
              <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I reviewed the recipient, {amount} and time. This releases the pass without bank verification.</label>
              <button type="button" className="btn btn-ink" disabled={busy||!matched} onClick={()=>void action("review_image")}>Approve &amp; release pass</button></>}
              {snapshot.state!=="unmatched"&&<button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>void action("unmatched")}>Needs follow-up</button>}
            </div> : <div className={styles.verify}>
              <strong>Verify bank credit &amp; confirm seat</strong>
              <p>Check the merchant bank statement for this booking. A report or screenshot is not proof of credit. If two transfers have the same amount, match the payer and reference before confirming.</p>
              <label>Bank transaction reference (admin only)
                <input value={ref} onChange={e=>{setRef(e.target.value);setMatched(false);}} maxLength={32} autoComplete="off" placeholder="Actual UPI / bank reference"/></label>
              <label className={styles.check}><input type="checkbox" checked={matched} onChange={e=>setMatched(e.target.checked)}/> I matched this booking to actual credit of {amount} in the merchant account.</label>
              <button className="btn btn-ink" type="button" disabled={busy||!matched||!referenceOK(ref)} onClick={()=>void action("confirm")}>{busy?"Saving…":"Verify payment & confirm seat"}</button>
              {snapshot.reported_at&&snapshot.state!=="unmatched"&&<button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>void action("unmatched")}>Credit not matched yet</button>}
            </div>}
          </>}
        </>}
      </>}
    </>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
    {(error||snapshot?.state!=="confirmed")&&<button type="button" className={`linkish ${styles.refresh}`} disabled={busy} onClick={()=>void load()}>Refresh payment status</button>}
  </section>;
}

