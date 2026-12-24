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
      const [api,qr]=await Promise.all([sdk(),QRCode.toDataURL("MINGLOS DEMO ONLY | "+orderId+" | INR "+amount,{width:300,margin:3})]);
      if(mine!==generation.current)return;
      sessionStorage.setItem("minglos-test-payee",payee.trim());
      sessionStorage.setItem(orderId,JSON.stringify({qr,amount,payee:payee.trim()}));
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
    <small>Simulation only. No money moves and no entry pass is issued.</small>
    <label style={{fontSize:13}}>UPI ID for preview only
      <input style={{display:"block",width:"100%",boxSizing:"border-box",background:"white",color:"#183a2e",padding:10,border:"1px solid #abc0ad",borderRadius:10,fontSize:16}} autoComplete="off" maxLength={80} placeholder="name@bank" value={payee} onChange={e=>setPayee(e.target.value)}/>
    </label>
    <button type="button" disabled={busy} className="btn btn-dark" onClick={open}>Try YouPI · ₹{(paise/100).toFixed(2)}</button>
    {status&&<small role="status">Demo result · {status}</small>}
  </section>
}
