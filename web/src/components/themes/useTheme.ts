"use client";
import {useEffect, useState, useCallback, useRef} from "react";
import { IS_STAGING } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";
import { effective, indiaDate, original, valid, type Setting } from "@/lib/site-themes";

export function useTheme() {
  const [setting,setSetting]=useState<Setting|null>(null);
  const [date,setDate]=useState(()=>indiaDate());
  const [failed,setFailed]=useState(false);
  const notify=useRef<BroadcastChannel|null>(null);
  const accept=useCallback((value:unknown)=>{
    if(!valid(value)) return;
    setFailed(false);
    setSetting(prev=>prev && prev.revision>=value.revision ? prev : value);
  },[]);
  const refresh=useCallback(async()=>{
    const db=IS_STAGING && getSupabase();
    if(!db)return;
    try {
      const {data,error}=await db.from("homepage_theme").select("mode,month,revision").single();
      if(error || !valid(data)) setFailed(true);
      else accept(data);
    } catch { setFailed(true); }
  },[accept]);
  useEffect(()=>{
    const db=IS_STAGING && getSupabase();
    if(!db)return;
    let stopped=false, connected=false, clock=0;
    const tick=()=>{
      clearTimeout(clock);
      const current=indiaDate();
      setDate(prev=>prev.next===current.next?prev:current);
      clock=window.setTimeout(tick,Math.min(86400000,Math.max(100,current.next-Date.now()+20)));
    };
    const sync=()=>{ if(!stopped && !document.hidden){ tick(); void refresh(); } };
    tick();
    void refresh();
    const channel=db.channel("homepage-theme-"+Math.random().toString(36).slice(2))
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"homepage_theme"},payload=>accept(payload.new))
      .subscribe(status=>{
        connected=status==="SUBSCRIBED";
        if(connected) sync(); // Also covers updates between the initial read and subscription.
      });
    if(typeof BroadcastChannel!=="undefined"){
      notify.current=new BroadcastChannel("minglos-theme");
      notify.current.onmessage=sync;
    }
    const fallback=setInterval(()=>{if(!connected) sync();},15000);
    document.addEventListener("visibilitychange",sync);
    window.addEventListener("pageshow",sync);
    window.addEventListener("online",sync);
    return ()=>{
      stopped=true;
      clearTimeout(clock); clearInterval(fallback);
      notify.current?.close(); notify.current=null;
      document.removeEventListener("visibilitychange",sync);
      window.removeEventListener("pageshow",sync);
      window.removeEventListener("online",sync);
      void db.removeChannel(channel);
    };
  },[accept,refresh]);
  return {setting,failed,refresh,date,month:effective(setting??original,date.month),
    saved(value:Setting){ accept(value); notify.current?.postMessage("refresh"); }};
}
