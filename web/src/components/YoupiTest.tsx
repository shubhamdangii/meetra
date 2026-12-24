"use client";
import { useEffect, useRef, useState } from "react";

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
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const modal=useRef<Modal|null>(null);
  const generation=useRef(0);
  useEffect(()=>{
    sessionStorage.removeItem("minglos-test-payee");
    if(location.hash.startsWith("#preview="))history.replaceState(history.state,"",location.pathname+location.search);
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
      sessionStorage.setItem(orderId,JSON.stringify({amount}));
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
    {paise===100 && <>
      <small>Owner test · Start the Windows launcher and type QR first. This opens the same local ₹1 order. A real payment will not confirm a booking.</small>
      <a target="_blank" rel="noopener noreferrer" href="http://127.0.0.1:8787/minglos" className="btn btn-dark">Open local YouPI · ₹1</a>
    </>}
    <small>Simulator only · No money moves and no entry pass is issued.</small>
    <button type="button" disabled={busy} className="btn btn-dark" onClick={open}>Try YouPI simulator · ₹{(paise/100).toFixed(2)}</button>
    {status&&<small role="status">{status.includes(" ")?status:"Demo result · "+status}</small>}
  </section>
}
