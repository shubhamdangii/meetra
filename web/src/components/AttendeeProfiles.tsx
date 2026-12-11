"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { TRIBES } from "@/lib/tribes";
import "./attendee-profiles.css";

type Guest = { avatar_url: string | null; details_visible: false } | { details_visible: true; first_name: string; avatar_url: string | null; bio: string | null; occupation: string | null; three_words: string[]; interests: string[]; attended_count: number; coming_solo: boolean };
type Directory = { eligible: boolean; guests: Guest[] };
const identity = (g: Guest) => JSON.stringify(g);
function Avatar({ guest }: { guest: Guest }) {
  const [failed,setFailed] = useState(false);
  return <span className="attendee-avatar">{guest.avatar_url && !failed ? <img src={guest.avatar_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)} /> : guest.details_visible ? (guest.first_name?.[0] || "?").toUpperCase() : <svg aria-hidden="true" viewBox="0 0 24 24" width="55%" height="55%" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2z"/></svg>}</span>;
}

export function AttendeeProfiles({ planRef, viewerConfirmed }: { planRef: string; viewerConfirmed: boolean }) {
  const auth=useAuth();
  // Remount before rendering another person's session or another event.
  return <DirectoryView key={planRef+":"+(auth.session?.user.id ?? "guest")+":"+viewerConfirmed} planRef={planRef} enabled={!!auth.session && viewerConfirmed} />;
}
function DirectoryView({planRef,enabled}:{planRef:string;enabled:boolean}) {
  const auth=useAuth();
  const [data,setData]=useState<Directory|null>(null), [error,setError]=useState(false), [retry,setRetry]=useState(0);
  const [selected,setSelected]=useState<string|null>(null);
  const dialog=useRef<HTMLDialogElement>(null), heading=useId();
  useEffect(()=>{
    let active=true, running=false;
    if(!enabled||!auth.client)return;
    async function load(){
      if(running||document.hidden)return;
      running=true;
      try{
        const {data,error}=await auth.client!.rpc("event_attendee_cards",{p_plan_ref:planRef});
        if(!active||document.hidden)return;
        if(error||!data||typeof data.eligible!=="boolean"||!Array.isArray(data.guests))throw Error("Directory unavailable");
        setData(data);setError(false);
      }catch{if(active){setData(null);setError(true);}}
      finally{running=false;}
    }
    void load();
    const timer=setInterval(load,15_000);
    const resume=()=>{if(document.hidden){setData(null);setSelected(null);}else void load();};
    window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);};
  },[auth.client,enabled,planRef,retry]);
  const guest=data?.eligible ? data.guests.find(g=>identity(g)===selected) : undefined;
  useEffect(()=>{if(guest&&dialog.current&&!dialog.current.open)dialog.current.showModal();else if(!guest&&dialog.current?.open)dialog.current.close();},[guest]);
  if(!enabled)return <p className="attendee-note">Confirmed guests can meet each other here. Photos are visible to confirmed guests; profile details require permission.</p>;
  if(error)return <p role="alert" className="attendee-note">Guest profiles are temporarily unavailable. <button type="button" className="linkish" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>;
  if(!data)return <p role="status" className="attendee-note">Loading guest profiles…</p>;
  if(!data.eligible)return <p className="attendee-note">Guest profiles unlock once your booking is confirmed.</p>;
  return <>
    <div className="attendee-directory">
      <p className="attendee-note">{data.guests.length ? "Tap a profile to meet your fellow guests." : "No other confirmed guests yet."}</p>
      {data.guests.length>0 && <ul className="attendee-grid">
        {data.guests.map((g,i)=><li key={identity(g)+i}><button type="button" aria-haspopup="dialog" className="attendee-card" onClick={()=>setSelected(identity(g))}>
          <Avatar guest={g}/>{g.details_visible ? <><b>{g.first_name || "Member"}</b><small>{g.coming_solo ? "Coming solo" : "Joining the group"}</small></> : <small>View photo</small>}
        </button></li>)}
      </ul>}
      <small className="attendee-note">Profile details are shown only when guests choose to share. <Link href="/profile/#attendee-privacy">Manage your visibility</Link>.</small>
    </div>
    <dialog className="attendee-dialog" ref={dialog} aria-labelledby={heading} onClose={()=>setSelected(null)} onClick={e=>{if(e.target===dialog.current)dialog.current?.close();}}>
      {guest && <>
        <div className="attendee-dialog-head"><span id={guest.details_visible ? undefined : heading} className="eyebrow">{guest.details_visible ? "Meet your fellow guest" : "Guest photo"}</span><button type="button" className="btn btn-white btn-sm" aria-label="Close profile" onClick={()=>dialog.current?.close()}>✕</button></div>
        <div className={`attendee-dialog-person ${guest.details_visible ? "" : "attendee-photo-only"}`}><Avatar key={identity(guest)} guest={guest}/>{guest.details_visible&&<><h2 id={heading}>{guest.first_name || "Member"}</h2>{guest.occupation&&<p>{guest.occupation}</p>}</>}</div>
        {guest.details_visible&&<>
        <div className="attendee-tags">{guest.coming_solo&&<span>Coming solo</span>}<span>{guest.attended_count} Minglos {guest.attended_count===1?"event":"events"} attended</span></div>
        {guest.bio&&<p className="attendee-bio">{guest.bio}</p>}
        {guest.three_words?.length>0&&<div><h3>Three words about me</h3><div className="attendee-tags">{guest.three_words.map((word,i)=><span key={i}>{word}</span>)}</div></div>}
        {guest.interests?.length>0&&<div><h3>Interests</h3><div className="attendee-tags">{TRIBES.filter(t=>guest.interests.includes(t.id)).map(t=><span key={t.id}>{t.icon} {t.name}</span>)}</div></div>}
        <p className="attendee-note">Say hello at the meetup. Contact details stay private.</p></>}
      </>}
    </dialog>
  </>;
}

export function AttendeePrivacySettings(){
  const auth=useAuth();
  return auth.session?<PrivacyForm key={auth.session.user.id}/>:null;
}
function PrivacyForm(){
  const auth=useAuth();
  const [enabled,setEnabled]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[retry,setRetry]=useState(0);
  const lock=useRef(false);
  useEffect(()=>{
    let active=true;
    if(!auth.client)return;
    setMessage("");
    auth.client.rpc("my_attendee_visibility").then(({data,error})=>{if(active){if(!error&&typeof data==="boolean")setEnabled(data);else setMessage("Could not load your privacy setting.");}},()=>{if(active)setMessage("Could not load your privacy setting.");});
    return()=>{active=false;};
  },[auth.client,retry]);
  async function save(value:boolean){
    if(!auth.client||enabled===null||lock.current)return;
    lock.current=true;setBusy(true);setMessage("");
    try{
      const {data,error}=await auth.client.rpc("set_my_attendee_visibility",{p_enabled:value});
      if(error||data!==value)throw Error("Not saved");
      setEnabled(value);setMessage(value?"Your profile is now shared with confirmed guests at your events.":"Only your profile photo is now visible to confirmed guests.");
    }catch{setMessage("Could not save your preference. Please retry.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <section id="attendee-privacy" className="pf-extra attendee-privacy" aria-labelledby="attendee-privacy-title">
    <span className="eyebrow">Privacy · Who's coming</span><h2 id="attendee-privacy-title">Event profile visibility</h2>
    <p>Confirmed guests at the same meetup can view your profile photo. Turn this on to also share your first name, bio, profession, three words, selected interests, attendance count and solo badge. Off means photo only. Contact details never appear here.</p>
    <label className="attendee-toggle"><input type="checkbox" checked={enabled===true} disabled={enabled===null||busy} onChange={e=>void save(e.target.checked)}/><span><b>Share my profile details with confirmed guests</b><small>{enabled===null?"Loading preference…":enabled?"Photo and profile details":"Photo only · details hidden"}</small></span></label>
    {message&&<p role="status">{message} {enabled===null&&<button type="button" className="linkish" onClick={()=>setRetry(v=>v+1)}>Retry</button>}</p>}
  </section>;
}
