"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { IS_STAGING } from "@/lib/config";
type Modal = {close:()=>void};
type SDK = {pay:(options:Record<string,unknown>)=>Promise<Modal>};
const base=process.env.NEXT_PUBLIC_BASE_PATH || "";
let loading:Promise<SDK>|undefined;
function sdk(){
  return loading ??= new Promise<SDK>((resolve,reject)=>{
    const script=document.createElement("script");
    script.type="module";
    script.src=base+"/youpi-checkout.js";
    script.onload=()=>{
      const api=(window as Window & {Youpi?:SDK}).Youpi;
      if(api?.pay)resolve(api);
      else {loading=undefined;reject(Error("SDK unavailable"))}
    };
    script.onerror=()=>{loading=undefined;reject(Error("SDK unavailable"))};
    document.head.appendChild(script);
  });
}
export default function YoupiTest({id,paise}:{id:number;paise:number}){
  const [payee,setPayee]=useState("");
  const [payment,setPayment]=useState<{qr:string;uri:string}|null>(null);
  const [warning,setWarning]=useState("");
  async function showQr(){
    if(!IS_STAGING||paise!==100||busy)return;
    setWarning("");setStatus("");setBusy(true);
    try{
      const vpa=payee.trim().toLowerCase();
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(vpa));
      if(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("")!=="687e4b383ce483b4eb43aa771a66ab7ccf067b2b2d0a87b8bf21cf82f40e4d3b"){
        setWarning("Enter the staging owner’s UPI ID ending in 5450@hdfc, without a final dot.");return;
      }
      const uri="upi://pay?pa="+vpa+"&pn=AKASH&am=1.00&cu=INR&tn=Minglos%20test";
      const qr=await QRCode.toDataURL(uri,{width:480,margin:4,errorCorrectionLevel:"M"});
      sessionStorage.setItem("minglos-test-payee",vpa);
      setPayment({qr,uri});
    }catch{setWarning("QR unavailable. Use a secure browser tab with storage enabled.")}
    finally{setBusy(false)}
  }
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const modal=useRef<Modal|null>(null);
  const generation=useRef(0);
  useEffect(()=>{
    const param=new URLSearchParams(location.hash.slice(1)).get("preview");
    if(param && /^[\w.-]+@[\w.-]+$/.test(param)){
      sessionStorage.setItem("minglos-test-payee",param);
      history.replaceState(history.state,"",location.pathname+location.search);
    }
    setPayee(sessionStorage.getItem("minglos-test-payee")||"");
    return ()=>{generation.current++;modal.current?.close()};
  },[]);
  async function open(){
    if(!IS_STAGING||busy)return;
    const mine=++generation.current;
    setBusy(true);setStatus("");
    try{
      const orderId="TEST-"+id+"-"+crypto.randomUUID();
      const amount=(paise/100).toFixed(2);
      const api=await sdk();
      if(mine!==generation.current)return;
      sessionStorage.setItem("minglos-test-payee",payee.trim());
      sessionStorage.setItem(orderId,JSON.stringify({amount,payee:payee.trim()}));
      modal.current=await api.pay({
        checkoutUrl:location.origin+base+"/youpi-frame.html?order="+orderId,
        orderId,amount:Number(amount),currency:"INR",name:"Minglos",
        handler:({status}:{status:string})=>setStatus(status),
        onFailed:()=>setStatus("FAILED"),
        onExpired:()=>setStatus("EXPIRED"),
        onCancelled:()=>setStatus(previous=>previous||"CANCELLED"),
        onClose:()=>{sessionStorage.removeItem(orderId);modal.current=null;setBusy(false)}
      });
    }catch{setBusy(false);setStatus("Could not load checkout. Try again.")}
  }
  if(!IS_STAGING)return null;
  return <section style={{padding:16,borderRadius:20,background:"#f2f6eb",color:"#183a2e",display:"grid",gap:12,textAlign:"left"}}>
    <strong>YOUPI PG · Test checkout</strong>
    <small>No entry pass is issued here. The simulator uses no money.</small>
    <label style={{fontSize:13}}>Recipient UPI ID
      <input style={{display:"block",width:"100%",boxSizing:"border-box",background:"white",color:"#183a2e",padding:10,border:"1px solid #abc0ad",borderRadius:10,fontSize:16}} autoComplete="off" maxLength={80} placeholder="name@bank" disabled={busy||!!payment} value={payee} onChange={e=>{setWarning("");setPayee(e.target.value)}}/>
    </label>
    {paise===100&&<div style={{display:"grid",gap:10,padding:14,borderRadius:14,background:"#fff",textAlign:"center"}}>
      <strong style={{color:"#983912"}}>Real ₹1 transfer · Owner test only</strong>
      <small>Approving in your UPI app sends real money. Check the recipient first. No automatic verification or booking credit. If already debited, do not retry.</small>
      {payment ? <>
        <span>{payee.trim()}</span>
        <img style={{width:"100%",maxWidth:280,margin:"auto"}} src={payment.qr} alt="Scan to transfer ₹1 via UPI"/>
        <a href={payment.uri} className="btn btn-dark">Open UPI app · ₹1</a>
        <button type="button" className="btn btn-white" onClick={()=>setPayment(null)}>Hide QR</button>
      </> : <button type="button" className="btn btn-dark" disabled={busy} onClick={showQr}>Show real ₹1 UPI QR</button>}
      {warning&&<small role="alert">{warning}</small>}
    </div>}
    {!payment&&<button type="button" disabled={busy} className="btn btn-dark" onClick={open}>Try YouPI simulator · ₹{(paise/100).toFixed(2)}</button>}
    {status&&<small role="status">Demo result · {status}</small>}
  </section>
}
