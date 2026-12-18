"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";
import { configureGa, disableGa, flushGaSignup, gaAvailable, gaEvent, gaPageCity, gaPreference, gaRoute, GA_CHANGED, setGaPreference } from "@/lib/ga4";
export function AnalyticsPreferences() {
  const [allowed,setAllowed]=useState(false);
  const [pref,setPref]=useState<ReturnType<typeof gaPreference>>(null);
  useEffect(()=>{const sync=()=>{setAllowed(gaAvailable());setPref(gaPreference());};sync();window.addEventListener(GA_CHANGED,sync);window.addEventListener("storage",sync);return()=>{window.removeEventListener(GA_CHANGED,sync);window.removeEventListener("storage",sync);};},[]);
  return allowed ? <PreferenceButtons pref={pref}/> : null;
}
function PreferenceButtons({pref}:{pref:ReturnType<typeof gaPreference>}) {
  return <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}} aria-label="Optional Google Analytics preference"><button type="button" className="btn btn-white btn-sm" aria-pressed={pref==="decline"} onClick={()=>setGaPreference("decline")}>Decline analytics</button><button type="button" className="btn btn-white btn-sm" aria-pressed={pref==="allow"} onClick={()=>setGaPreference("allow")}>Allow analytics</button></div>;
}
export function GoogleAnalytics() {
  const path=usePathname()??"/";
  const {city,ready}=useApp();
  const [pref,setPref]=useState<ReturnType<typeof gaPreference>>(null);
  const [available,setAvailable]=useState(false);
  const lastPage=useRef("");
  useEffect(()=>{const sync=()=>{setAvailable(gaAvailable());setPref(gaPreference());};sync();window.addEventListener(GA_CHANGED,sync);window.addEventListener("storage",sync);return()=>{window.removeEventListener(GA_CHANGED,sync);window.removeEventListener("storage",sync);};},[]);
  useEffect(()=>{
    const track=()=>{
      const route=gaRoute(path);
      const pageCity=gaPageCity(path,city);
      if(!ready||!available||pref!=="allow"||!route||!configureGa(route,pageCity)){disableGa();lastPage.current="";return;}
      flushGaSignup();
      if(lastPage.current===path) return;
      lastPage.current=path;gaEvent("page_view",pageCity);if(route==="event")gaEvent("meetup_view",pageCity);
    };
    track();document.addEventListener("visibilitychange",track);
    return()=>document.removeEventListener("visibilitychange",track);
  },[path,city,ready,available,pref]);
  if(!ready||!available||pref!==null||!gaRoute(path))return null;
  return <aside aria-label="Analytics privacy choice" style={{position:"fixed",zIndex:90,right:12,left:12,bottom:"calc(88px + env(safe-area-inset-bottom, 0px))",maxWidth:380,marginLeft:"auto",padding:14,background:"#fff",color:"#304404",border:"1px solid #dce2cc",borderRadius:16,boxShadow:"0 4px 20px #30440420",fontSize:13}}>
    <strong>Help improve Minglos</strong><p style={{margin:"5px 0 10px"}}>Optional Google Analytics measures visits and activity. No names, contact details or booking codes. <a href="/about/#privacy" style={{textDecoration:"underline"}}>Privacy</a></p><PreferenceButtons pref={pref}/>
  </aside>;
}
