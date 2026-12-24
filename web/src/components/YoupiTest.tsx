"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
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
  const {client,me}=useAuth();
  const gateway=process.env.NEXT_PUBLIC_STAGING_YOUPI_ORIGIN;
  async function hosted(){
    if(!IS_STAGING||!gateway||!client||!me||busy||paise!==100||!id)return;
    setBusy(true);setStatus("");
    try{
      const origin=new URL(gateway);
      if(origin.protocol!=="https:"||origin.origin!==gateway)throw Error();
      const {data,error}=await client.functions.invoke("staging-youpi",{body:{id}});
      if(error)throw error;
      const link=new URL(data.checkoutUrl);
      if(link.origin!==gateway||!link.pathname.startsWith("/checkout/"))throw Error();
      location.assign(link.href);
    }catch{setStatus("Could not open YouPI. Check your booking before retrying.");setBusy(false)}
  }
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
    {gateway && id>0 && paise===100 && me ? <button type="button" disabled={busy} className="btn btn-dark" onClick={hosted}>Open YouPI checkout · real ₹1</button> :
    <small>Real payments unavailable here. The simulator does not move money or issue a pass.</small>}
    <button type="button" disabled={busy} className="btn btn-dark" onClick={open}>Try YouPI simulator · ₹{(paise/100).toFixed(2)}</button>
    {status&&<small role="status">{status.includes(" ")?status:"Demo result · "+status}</small>}
  </section>
}
