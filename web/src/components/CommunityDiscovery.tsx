"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { TRIBES, validTribes, isSoloEvent } from "@/lib/tribes";
import { useApp } from "./AppProvider";
import { bookingState } from "@/lib/events";
import "./community-discovery.css";
import { SettingsInfo } from "./SettingsInfo";

// Share only concurrent reads for the same signed-in account/client; do not cache private results.
const privateReads = new WeakMap<object, Map<string, Promise<unknown>>>();
function concurrentRead<T>(client: object, key: string, load: () => PromiseLike<T>): Promise<T> {
 let reads = privateReads.get(client);
 if (!reads) { reads = new Map(); privateReads.set(client, reads); }
 const existing = reads.get(key);
 if (existing) return existing as Promise<T>;
 const request = Promise.resolve(load()).finally(() => { if (reads.get(key) === request) reads.delete(key); });
 reads.set(key, request);
 return request;
}

export function useTribes() {
 const auth=useAuth(), uid=auth.me?.id;
 const [snapshot,setSnapshot]=useState<{uid?:string;items:string[]}>({items:[]});
 const [busy,setBusy]=useState(false), [error,setError]=useState("");
 useEffect(()=>{
  let live=true; setSnapshot({uid,items:[]}); setError(""); setBusy(false);
  if(!uid||!auth.client) return;
  setBusy(true);
  concurrentRead(auth.client, "tribes:"+uid, () => auth.client!.rpc("my_tribes")).then(({data,error})=>{if(!live)return;setBusy(false);if(error)setError("Could not load your interests.");else setSnapshot({uid,items:validTribes(data)});},()=>{if(live){setBusy(false);setError("Could not load your interests.");}});
  return ()=>{live=false;};
 },[uid,auth.client]);
 return {items:snapshot.uid===uid?snapshot.items:[],busy,error};
}
export function TribeSettings() {
 const auth=useAuth(); return <TribeForm key={auth.me?.id||"guest"}/>;
}
const shortTribeName: Record<string, string> = {
  "Fitness lovers": "Fitness fans",
  "Board game lovers": "Board gamers",
  "New in the city": "New in town",
};

function TribeForm(){
 const auth=useAuth(); const prefs=useTribes();
 const [draft,setDraft]=useState<string[]|null>(null),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const selected=draft??prefs.items;
 async function save(){
  if(!auth.client||!auth.me||saving)return;
  setSaving(true);setNotice("");
  try{const {data,error}=await auth.client.rpc("save_my_tribes",{p_tribes:selected});if(error)throw error;setDraft(validTribes(data));setNotice("Interests saved. Your recommendations are updated.");}
  catch{setNotice("Could not save interests. Please retry.");}finally{setSaving(false);}
 }
 return <section className="tribe-panel" id="my-tribe" aria-labelledby="tribe-title">
   <span className="eyebrow">Make it yours</span><h2 id="tribe-title">Find My Tribe</h2>
   <p>Pick what you enjoy and we’ll suggest more plans that fit. Your interests stay private.</p>
   {!auth.session?<button className="btn btn-sun" onClick={()=>auth.requireLogin("/profile/#my-tribe")}>Sign in to choose interests</button>:<>
   <div className="tribe-options">{TRIBES.map(t=><button key={t.id} type="button" aria-pressed={selected.includes(t.id)} disabled={prefs.busy||saving||!!prefs.error} onClick={()=>{setNotice("");setDraft(selected.includes(t.id)?selected.filter(x=>x!==t.id):[...selected,t.id]);}}><span aria-hidden="true">{t.icon}</span><span>{shortTribeName[t.name] ?? t.name}</span></button>)}</div>
   {prefs.error&&<p role="alert">{prefs.error} <button className="linkish" onClick={()=>location.reload()}>Retry</button></p>}
   <div className="tribe-actions"><button className="btn btn-sun" disabled={saving||prefs.busy||!!prefs.error||draft===null} onClick={()=>void save()}>{saving?"Saving…":"Save my interests"}</button> <Link prefetch={false} className="btn btn-white" href="/events/?tribe=1">Explore my tribe →</Link></div>
   {notice&&<p role="status">{notice}</p>}</>}
 </section>;
}
export function CommunityDiscovery(){
 const {upcoming,customLoaded}=useApp();
 // The homepage club is national; the browsing city still controls regular meetups.
 const count=upcoming.filter(e=>isSoloEvent(e)&&bookingState(e)==="open").length;
 return <section className="wrap community-discovery" aria-label="Meet your people">
   <article className="community-card solo-club"><span className="eyebrow">All cities · No plus-one needed</span><h2>Come Alone Club.</h2><p>Come solo. Meet others who came solo too. Explore solo meetups across cities, one seat per person.</p><Link prefetch={false} className="btn btn-sun" href="/events/?solo=1&booking=open&club=1">{customLoaded&&count===0?"Explore the club":count>0? "See "+count+" solo plan"+(count===1?"":"s"):"Explore the club"} →</Link></article>
   <article className="community-card tribe-club"><span className="eyebrow">People like you</span><h2>Find My Tribe.</h2><p>Foodies, night owls, introverts and more. Discover experiences that fit your interests.</p><Link prefetch={false} className="btn btn-white" href="/profile/#my-tribe">Choose my interests →</Link></article>
 </section>;
}

export function SavedSeatWatch({eventId,canSubscribe=true}:{eventId:string;canSubscribe?:boolean}){
 const auth=useAuth();
 return <SavedWatchSession key={(auth.me?.id??"guest")+":"+eventId} eventId={eventId} canSubscribe={canSubscribe}/>;
}
function SavedWatchSession({eventId,canSubscribe}:{eventId:string;canSubscribe:boolean}){
 const auth=useAuth(), [on,setOn]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let live=true;if(!auth.me||!auth.client)return;
  concurrentRead(auth.client, "saved-watches:"+auth.me.id, () => auth.client!.rpc("my_saved_event_watches")).then(({data,error})=>{if(!live)return;if(error)setError("Could not load seat alerts.");else {setOn(Array.isArray(data)&&data.includes(eventId));setError("");}},()=>{if(live)setError("Could not load seat alerts.");});
  return()=>{live=false};
 },[auth.me?.id,auth.client,eventId,retry]);
 async function toggle(){
  if(!canSubscribe&&on!==true)return;
  if(!auth.session){auth.requireLogin("/saved/");return;}
  if(!auth.client||on===null||busy)return;
  setBusy(true);setError("");
  try{const {data,error}=await auth.client.rpc("set_saved_event_watch",{p_ref:eventId,p_enabled:!on});if(error)throw error;setOn(data===true);}
  catch{setError("Couldn't update seat alerts. Try again.");}finally{setBusy(false);}
 }
 if(!canSubscribe&&on!==true)return null;
 return <div><button className="btn btn-white btn-sm" type="button" disabled={busy||(!!auth.session&&on===null)} aria-pressed={on===true} title="One alert when an available seat opens; not a reservation" onClick={()=>void toggle()}>{busy?"Updating…":on===true?"🔔 Stop seat alerts":"🔔 Alert me when a seat opens"}</button>{error&&<small role="alert">{error} <button className="linkish" onClick={()=>setRetry(x=>x+1)}>Retry</button></small>}</div>;
}

export function SavedAlertPreference(){
 const auth=useAuth(), [enabled,setEnabled]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{let live=true;if(!auth.me||!auth.client)return;auth.client.rpc("my_saved_alert_preference").then(({data,error})=>{if(!live)return;if(error)setMessage("Could not load alert preference.");else{setEnabled(data===true);setMessage("");}},()=>{if(live)setMessage("Could not load alert preference.");});return()=>{live=false};},[auth.me?.id,auth.client,revision]);
 async function update(){
  if(!auth.client||enabled===null||busy)return;
  setBusy(true);setMessage("");
  try{const {data,error}=await auth.client.rpc("set_saved_alert_preference",{p_enabled:!enabled});if(error)throw error;setEnabled(data===true);setMessage("Preference saved.");}
  catch{setMessage("Could not save preference. Retry.");}finally{setBusy(false);}
 }
 return <section className="pf-extra" aria-label="Optional notifications"><div><SettingsInfo title="Saved event alerts" heading="h3"><p>Control optional seat-opening notifications across your account. Important booking and security updates stay on.</p></SettingsInfo>{message&&<small role="status">{message} {enabled===null&&<button className="linkish" onClick={()=>setRevision(x=>x+1)}>Retry</button>}</small>}</div><button className="btn btn-white btn-sm" disabled={busy||enabled===null} aria-pressed={enabled===true} onClick={()=>void update()}>{busy?"Saving…":enabled===null?"Checking…":enabled?"On · Turn off":"Off · Turn on"}</button></section>;
}

export function WaitlistOffer({requestId}:{requestId:number}){
 const auth=useAuth();return <WaitlistOfferSession key={(auth.me?.id??"guest")+":"+requestId} requestId={requestId}/>;
}
function WaitlistOfferSession({requestId}:{requestId:number}){
 const auth=useAuth(),[offer,setOffer]=useState<{expires_at:string;accepted_at:string|null;expired_at:string|null}|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{let live=true;const load=()=>{if(!auth.client||!auth.me)return;auth.client.rpc("my_waitlist_offer",{p_request:requestId}).then(({data,error})=>{if(live&&!error)setOffer(data?.expires_at?data:null);});};load();const timer=setInterval(()=>{setNow(Date.now());load();},15000);return()=>{live=false;clearInterval(timer)};},[auth.client,auth.me?.id,requestId]);
 if(!offer)return null;
 const expired=!!offer.expired_at || Date.parse(offer.expires_at)<=now;
 async function accept(){
  if(!auth.client||busy)return;setBusy(true);setMessage("");
  try{const {data,error}=await auth.client.rpc("accept_waitlist_offer",{p_request:requestId});if(error||data!==true){setMessage("Invitation changed or expired. Refresh to see your latest status.");return;}setOffer(o=>o?{...o,accepted_at:new Date().toISOString()}:o);setMessage("Interest confirmed. The host or team still needs to approve your request.");}catch{setMessage("Could not confirm interest. Retry.");}finally{setBusy(false);}
 }
 return <div className="tribe-panel" style={{padding:14,marginBlock:10}}><b>🎟 Waitlist invitation</b><p>{offer.accepted_at?"Interest confirmed · awaiting host/team approval.":expired?"Invitation expired. Check your latest request status.":"A seat may be available. Confirm interest by "+new Date(offer.expires_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+". This does not confirm your booking."}</p>{!expired&&!offer.accepted_at&&<button type="button" className="btn btn-sun btn-sm" disabled={busy} onClick={()=>void accept()}>{busy?"Confirming…":"I'm still interested"}</button>}{message&&<small role="status">{message}</small>}</div>;
}
