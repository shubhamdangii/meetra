"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {cityName} from "@/lib/events";
import {localShots,cityPhotos,selectShots,type Shot} from "@/lib/cityPhotos";
import {responsiveImage} from "@/lib/responsive-images";
import {Lightbox} from "./Photos";
import "./city-carousel.css";

export function CityCarousel({city,revision,order,children}:{city:string;revision?:number;order?:string[];children:ReactNode}){
 const [rows,setRows]=useState<Shot[]|null>(null);
 const [index,go]=useState(0),[zoom,open]=useState<number|null>(null);
 const [play,setPlay]=useState(false),[visible,show]=useState(false);
 useEffect(()=>{
   if(city)return;
   try{
     const selected=JSON.parse(localStorage.getItem("mt-browsing-city")||"null");
     const cover=localShots(selected)[0];
     if(!cover)return;
     const pre=new Image();
     const attr=responsiveImage(cover.src,"(max-width:600px) 85vw, 425px");
     pre.sizes=attr.sizes??"";pre.srcset=attr.srcSet??"";pre.src=cover.src;
   }catch{/* Storage may be disabled. */}
 },[city]);
 const root=useRef<HTMLDivElement>(null),start=useRef(0),drag=useRef(false);
 const fallback=localShots(city);
 const list=selectShots(rows??(order?.some(k=>k.startsWith("photo-"))?[]:fallback),order);
 const n=list.length,i=n?index%n:0,p=list[i];
 useEffect(()=>{
   const mq=matchMedia("(prefers-reduced-motion: reduce)");
   const sync=()=>setPlay(!mq.matches);
   sync();mq.addEventListener("change",sync);
   return ()=>mq.removeEventListener("change",sync);
 },[]);
 useEffect(()=>{
   if(!root.current)return;
   const observe=new IntersectionObserver(([entry])=>show(entry.isIntersecting));
   observe.observe(root.current);
   return ()=>observe.disconnect();
 },[!!p]);
 useEffect(()=>{
   if(!city || city==="all")return;
   let active=true;
   const load=()=>{if(!document.hidden)void cityPhotos(city).then(r=>{
     if(active)setRows(r);
   }).catch(()=>{if(active)setRows(old=>old??localShots(city))})};
   load();document.addEventListener("visibilitychange",load);
   return ()=>{active=false;document.removeEventListener("visibilitychange",load)};
 },[city,revision??0]);
 useEffect(()=>{go(0);open(null)},[revision]);
 useEffect(()=>{
   if(n<2||!visible||!play||zoom!==null)return;
   const id=setInterval(()=>{if(!document.hidden)go(x=>(x+1)%n)},6500);
   return ()=>clearInterval(id);
 },[n,play,visible,zoom]);
 if(!p)return rows?<div className="cs-original">{children}</div>:<div className="swap-art cs-loading" aria-hidden="true"/>;
 const move=(delta:number)=>{setPlay(false);go((i+delta+n)%n)};
 return <div ref={root} className="swap-art cityshot" role="region" aria-label="City meetup photos"
   onKeyDown={e=>{if(zoom===null&&["ArrowRight","ArrowLeft"].includes(e.key))move(e.key==="ArrowRight"?1:-1)}}>
  <div className="cs-print">
   <button className="cs-pic" aria-label="Open full photo" onPointerDown={e=>{start.current=e.clientX;drag.current=false;e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerUp={e=>{const dx=e.clientX-start.current;if(Math.abs(dx)>40){drag.current=true;move(dx<0?1:-1)}}}
    onClick={e=>{if(!drag.current||!e.detail)open(i)}}>
    <img draggable={false} src={p.src} {...responsiveImage(p.src,"(max-width:600px) 85vw, 425px")} fetchPriority="high" decoding="async" alt={p.caption}
      onError={()=>setRows(r=>(r??fallback).filter(x=>x.key!==p.key))}/>
    {n>1&&<span>{i+1} / {n}</span>}
   </button>
   <div className="cs-footer"><div><b>{p.caption}</b><small>{cityName(city)}{p.day&&" · "+new Date(p.day).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"})}</small></div>
   {n>1&&<><button aria-label="Previous photo" onClick={()=>move(-1)}>‹</button>
   <button aria-label={play?"Pause slideshow":"Play slideshow"} onClick={()=>setPlay(!play)}>{play?"Ⅱ":"▶"}</button>
   <button aria-label="Next photo" onClick={()=>move(1)}>›</button></>}</div>
  </div>
  <Lightbox photos={list} index={zoom!==null&&zoom<n?zoom:null} onIndex={v=>{open(v);if(v!==null)go(v)}}/>
 </div>
}
