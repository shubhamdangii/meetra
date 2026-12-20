"use client";
import { useEffect, useState, useRef } from "react";
import { useAuth } from "./AuthProvider";
import { CONFIG, IS_STAGING } from "@/lib/config";

export function MerchantQR({ id, admin=false, onPaid }: {id:number; admin?:boolean; onPaid?:()=>void}) {
  const {client}=useAuth();
  const [receipt,setReceipt]=useState<{paise:number;utr?:string}|null>(null);
  const [input,setInput]=useState("");
  const [error,setError]=useState("");
  const [payee,setPayee]=useState("");
  const [qr,setQR]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const enabled=IS_STAGING && CONFIG.supabaseUrl.replace(/\/$/,"")==="https://xzpujadspyhrtassekkd.supabase.co";
  useEffect(()=>{
    if(!enabled||!client)return;
    let alive=true;
    setError("");setReceipt(null);setQR("");
    void (async()=>{
      try {
        const {data,error}=await client.rpc("stg_upi",{p_id:id,p_action:admin?"review":"read"});
        if(!alive)return;
        if(error||!data?.paise)throw Error();
        if(!admin&&!data.utr){
          const {default:QRCode}=await import("qrcode");
          if(typeof data.uri!=="string" || !data.uri.startsWith("upi://pay?")) throw Error();
          const img=await QRCode.toDataURL(data.uri,{width:480,margin:4,errorCorrectionLevel:"M"});
          if(alive){setPayee(new URL(data.uri).searchParams.get("pn") || "the intended recipient");setQR(img);}
        }
        if(alive)setReceipt(data);
      } catch {if(alive)setError("Unable to load payment details. Refresh your booking.");}
    })();
    return ()=>{alive=false};
  },[enabled,client,id,admin]);
  if(!enabled||!client)return null;
  const ref=input.trim();
  const amount=receipt ? "₹"+(receipt.paise/100).toLocaleString("en-IN") : "";
  async function update(action:"submit"|"confirm"|"reject"){
    if(!client||!receipt||lock.current)return;
    if(action==="confirm"&&!window.confirm("Check your PhonePe or bank statement first. Confirm receipt of "+amount+" for this UTR and unlock the staging pass?"))return;
    lock.current=true;setBusy(true);setError("");
    try{
      const {data,error}=await client.rpc("stg_upi",{p_id:id,p_action:action,p_utr:action==="reject"?receipt.utr:ref,p_paise:receipt.paise});
      if(error||!data)throw Error();
      setInput("");
      if(data.verified){setReceipt(null);onPaid?.();return;}
      setReceipt(data);
    }catch{setError("Could not save. Check the UTR and refresh before retrying.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <section aria-label="PhonePe UPI" style={{display:"grid",gap:10,padding:16,borderRadius:18,background:"#f3f7eb",color:"#192e25",width:"100%",minWidth:0,boxSizing:"border-box",gridColumn:"1 / -1"}}>
    <small style={{fontWeight:700}}>STAGING · REAL UPI QR · Do not pay for a test</small>
    <strong style={{fontSize:19}}>PhonePe UPI · {amount}</strong>
    {!receipt&&!error&&<span role="status">Checking booking…</span>}
    {receipt&&!admin&&!receipt.utr&&<>
      {qr&&<img src={qr} width={240} height={240} style={{margin:"auto",maxWidth:"100%",height:"auto",borderRadius:12}} alt="PhonePe UPI payment QR"/>}
      <small>This QR sends real money. For an intended payment, check the recipient is {payee} and enter {amount} manually. If already paid, do not pay again. Submit the UTR below.</small>
    </>}
    {receipt?.utr&&<p role="status">{admin?"Submitted UTR "+receipt.utr:"Awaiting admin verification · UTR ending "+receipt.utr.slice(-4)+". Your pass stays locked until verified."}</p>}
    {admin&&receipt&&!receipt.utr&&<p>Waiting for the payment reference.</p>}
    {receipt&&(admin?!!receipt.utr:!receipt.utr)&&<>
      <label>{admin?"Check the amount and UTR in your statement before confirming":"UPI reference (UTR)"}
        <input className="adm-search" style={{width:"100%",padding:12,boxSizing:"border-box",background:"white",border:"1px solid #bac8b2",borderRadius:12,fontSize:16}} inputMode="numeric" autoComplete="off" maxLength={12} placeholder="12 digits" value={input} onChange={e=>setInput(e.target.value.replace(/\D/g,""))}/>
      </label>
      <button type="button" className="btn btn-ink" disabled={busy||ref.length!==12||(admin&&receipt.utr!==ref)} onClick={()=>update(admin?"confirm":"submit")}>{busy?"Saving…":admin?"Confirm bank credit":"Submit UTR"}</button>
      {admin&&<button type="button" className="btn btn-white" disabled={busy} onClick={()=>update("reject")}>Request a new UTR</button>}
    </>}
    {error&&<p role="alert">{error}</p>}
    {(error||receipt?.utr||admin)&&<button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>window.location.reload()}>Refresh booking</button>}
  </section>;
}
