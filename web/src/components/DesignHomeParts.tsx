"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { EventCard } from "./ui";
import { cityPhotos, localShots, publicDiaryCovers, type Shot } from "@/lib/cityPhotos";
import { isExploreEvent, startsAt, eventSeriesKey } from "@/lib/events";

const stories = [
  ["Come solo. Leave with a group chat.", "Meet new people"],
  ["A little less scrolling. More actual plans.", "Minglos nights"],
  ["Good chai, great company.", "Make new friends"],
  ["One plan can change your weekend.", "Find your people"],
  ["Different people. Same table.", "Hosted meetups"],
] as const;
const steps = [
  ["Pick a plan", "Find a meetup you would actually enjoy."],
  ["Request a seat", "The team reviews your request and confirms the next step."],
  ["Show up", "Your host helps everyone feel included."],
] as const;
const categories = [
  ["Sport","🎾","Sport meetup"],["Games","🎮","Games meetup"],["Movies","🍿","Movie night"],["Party","🎤","Music or party"],
  ["Food","🍜","Food meetup"],["Deep talks","☕","Chai and conversations"],["Make","🏺","Creative workshop"],["Outdoors","⛺","Outdoor meetup"],
] as const;

export function DesignIntro() {
  const { city } = useApp();
  const [photos, setPhotos] = useState<Shot[]>([]);
  const [mode, setMode] = useState<"table"|"people">("people");
  const [start, setStart] = useState(0);
  const reduced = useReducedMotion();
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => { let active=true; const cached=city?localShots(city):[]; setPhotos(cached); if(city)Promise.all([cityPhotos(city).catch(()=>[]), publicDiaryCovers().catch(()=>[])]).then(([items,diaries])=>{if(!active)return; const seen=new Set<string>();setPhotos([...items,...cached,...diaries.filter(p=>p.city===city)].filter(p=>{if(!p.src||seen.has(p.src))return false;seen.add(p.src);return true}));}); return ()=>{active=false}; },[city]);
  const navigate = (n:number) => {setStart(s=>(s+n+stories.length)%stories.length);rail.current?.scrollTo({left:0,behavior:reduced?"instant":"smooth"});};
  return <section className="design-intro" aria-label="Discover Minglos">
    <div className="design-intro-toolbar">
      <div className="design-toggle" role="group" aria-label="How Minglos works or community photos">
        <button type="button" aria-pressed={mode==="table"} onClick={()=>setMode("table")}>Table</button>
        <button type="button" aria-pressed={mode==="people"} onClick={()=>setMode("people")}>People</button>
      </div>
      {mode==="people" && <div className="design-story-controls"><button type="button" onClick={()=>navigate(-1)} aria-label="Previous story">‹</button><span>{start+1} of {stories.length}</span><button type="button" onClick={()=>navigate(1)} aria-label="Next story">›</button></div>}
    </div>
    {mode==="table" ? <div className="design-steps">{steps.map(([title,copy],i)=><motion.div key={title} initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.25,delay:reduced?0:i*.035}}><h2>{title}</h2><p>{copy}</p><Link href="/about/">How it works ›</Link></motion.div>)}</div>
    : <div className="design-stories" ref={rail}>{stories.map((_,n)=>{const i=(start+n)%stories.length;const [title,label]=stories[i];return <motion.div key={i} className="design-story" layout={!reduced} initial={reduced?false:{opacity:.6,y:6}} animate={{opacity:1,y:0}} transition={{duration:.25}}>
      <h2>{title}</h2>{photos.length>0&&<div className="design-polaroids" aria-hidden="true">{[0,1,2].slice(0,Math.min(3,photos.length)).map((offset)=>{const photo=photos[(i+offset)%photos.length];return <img key={offset} src={photo.src} alt="" loading="lazy" decoding="async"/>})}</div>}
      <div className="design-story-footer"><span>{label}</span><Link href="/past/">See moments ›</Link></div></motion.div>})}</div>}
  </section>;
}

export function DesignRequest() {
  const router=useRouter();
  const [idea,setIdea]=useState("");
  const request=(value:string)=>router.push("/swipe/?tab=idea&title="+encodeURIComponent(value.trim().slice(0,80)));
  return <section className="wrap design-request" aria-labelledby="design-request-heading">
    <h2 id="design-request-heading">Request your plan</h2><p>What would you love to do in your city?</p>
    <div className="design-categories">{categories.map(([label,emoji,title],i)=><button key={label} type="button" onClick={()=>request(title)}><span className={"design-category-icon tone-"+i} aria-hidden="true">{emoji}</span><span>{label}</span></button>)}</div>
    <form onSubmit={e=>{e.preventDefault();request(idea)}}><input type="text" aria-label="Describe your plan" value={idea} onChange={e=>setIdea(e.target.value)} placeholder="A midnight chai drive?" maxLength={80} required minLength={3}/><button type="submit">Request</button></form>
  </section>;
}

export function DesignFirstTime() {
  const { upcoming, inCity, ready, customLoaded }=useApp();
  const plans=useMemo(()=>{const seen=new Set<string>();return upcoming.filter(inCity).filter(e=>isExploreEvent(e,Date.now())).sort((a,b)=>+startsAt(a)-+startsAt(b)).filter(e=>{const k=eventSeriesKey(e);if(seen.has(k))return false;seen.add(k);return true}).slice(0,8)},[upcoming,inCity]);
  if(!ready||!customLoaded||!plans.length)return null;
  return <section className="wrap design-first" aria-labelledby="design-first-heading"><div className="design-section-heading"><h2 id="design-first-heading">First time? Start here</h2><Link href="/events/">See all ›</Link></div><p>Come on your own. Find a plan that feels like you.</p>
  <div className="design-first-rail">{plans.map((e,i)=><EventCard key={e.id} e={e} index={i} compact />)}</div></section>;
}
