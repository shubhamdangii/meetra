"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { analyticsPageGroup } from "@/lib/site-analytics-routes";
const enabled = IS_STAGING || process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED === "true";
function report(route:string,metric:string,ms?:number) {
  if (!enabled || !CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey || navigator.doNotTrack==="1" || (navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl) return;
  void fetch(CONFIG.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rpc/record_site_metric",{
    method:"POST",keepalive:true,credentials:"omit",referrerPolicy:"no-referrer",
    headers:{"Content-Type":"application/json",apikey:CONFIG.supabaseAnonKey,Authorization:"Bearer "+CONFIG.supabaseAnonKey},
    body:JSON.stringify({p_route:route,p_metric:metric,p_milliseconds:ms===undefined?null:Math.min(60000,Math.max(0,Math.round(ms)))})
  }).catch(()=>{});
}
let lastPath = "", initialVitals = false;
export function SiteAnalytics() {
  const pathname = usePathname() ?? "/";
  useEffect(()=>{
    if(!enabled)return;
    const firstRoute=!initialVitals;
    initialVitals=true;
    const route=analyticsPageGroup(pathname);
    if(!route || document.visibilityState!=="visible"){lastPath="";return;}
    if(lastPath!==pathname){lastPath=pathname;report(route,"page_view");}
    let lcp=0, interaction=0;
    let lcpObserver:PerformanceObserver|undefined, interactionObserver:PerformanceObserver|undefined;
    if(firstRoute){
      try{lcpObserver=new PerformanceObserver(list=>{for(const entry of list.getEntries())lcp=Math.max(lcp,entry.startTime);});lcpObserver.observe({type:"largest-contentful-paint",buffered:true});}catch{}
    }
    try{interactionObserver=new PerformanceObserver(list=>{for(const entry of list.getEntries())if((entry as PerformanceEntry & {interactionId?:number}).interactionId)interaction=Math.max(interaction,entry.duration);});interactionObserver.observe({type:"event",durationThreshold:40} as PerformanceObserverInit);}catch{}
    let sent=false;
    const flush=()=>{if(sent)return;sent=true;if(lcp)report(route,"lcp_ms",lcp);if(interaction)report(route,"interaction_ms",interaction);};
    const visibility=()=>{if(document.visibilityState==="hidden")flush();};
    window.addEventListener("pagehide",flush);document.addEventListener("visibilitychange",visibility);
    return ()=>{flush();lcpObserver?.disconnect();interactionObserver?.disconnect();window.removeEventListener("pagehide",flush);document.removeEventListener("visibilitychange",visibility);};
  },[pathname]);
  return null;
}
