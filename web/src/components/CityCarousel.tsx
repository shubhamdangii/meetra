"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {cityName} from "@/lib/events";
import {localShots,cityPhotos,selectShots,type Shot} from "@/lib/cityPhotos";
import {responsiveImage,carouselImage as thumbnail} from "@/lib/responsive-images";
function carouselImage(src:string,width:number){
 const fallback=thumbnail(src,width).src;
 const {srcSet}=responsiveImage(src);
 if(!srcSet)return {src};
 // Compact preview only. Opening a photo still uses the full gallery asset.
 const choices=srcSet.split(", ").filter(item=>parseInt(item.slice(item.lastIndexOf(" ")+1),10)<=480);
 return choices.length ? {src:fallback,srcSet:choices.join(", "),sizes:width+"px"} : {src};
}
import {Lightbox} from "./Photos";
import "./city-carousel.css";

export function CityCarousel({city,initial,label,revision,order,children}:{city:string;initial:boolean;label?:string;revision?:number;order?:string[];children:ReactNode}){
 const [rows,setRows]=useState<Shot[]|null>(null);
 const [index,go]=useState(0),[zoom,open]=useState<number|null>(null);
 const [play,setPlay]=useState(false),[visible,show]=useState(false);
 useEffect(()=>{
   if(!initial)return;
   try{
     const selected=JSON.parse(localStorage.getItem("mt-browsing-city")||"null");
     const cover=localShots(selected)[0];
     if(!cover||city===selected)return;
     const pre=new Image();
     const attr=carouselImage(cover.src,425);
     pre.sizes=attr.sizes??"";pre.srcset=attr.srcSet??"";pre.src=attr.src;
   }catch{/* Storage may be disabled. */}
 },[city,initial]);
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
   if(initial||!city || city==="all")return;
   let active=true;
   const load=()=>{if(!document.hidden)void cityPhotos(city).then(r=>{
     if(active)setRows(r);
   }).catch(()=>{if(active)setRows(old=>old??localShots(city))})};
   load();document.addEventListener("visibilitychange",load);
   return ()=>{active=false;document.removeEventListener("visibilitychange",load)};
 },[city,initial,revision??0]);
 useEffect(()=>{go(0);open(null)},[revision]);
 useEffect(()=>{
   if(n<2||!visible||!play||zoom!==null)return;
   const id=setInterval(()=>{if(!document.hidden)go(x=>(x+1)%n)},6500);
   return ()=>clearInterval(id);
 },[n,play,visible,zoom]);
 if(!p)return rows?<div className="cs-original">{children}</div>:<div className="swap-art cs-loading" aria-hidden="true"/>;
 const move=(delta:number)=>{setPlay(false);go((i+delta+n)%n)};
 return <div ref={root} className={"swap-art cityshot"+(initial?" cs-first-visit":"")} role="region" aria-label="City meetup photos"
   onKeyDown={e=>{if(zoom===null&&["ArrowRight","ArrowLeft"].includes(e.key))move(e.key==="ArrowRight"?1:-1)}}>
  <div className="cs-print">
   <button className="cs-pic" aria-label="Open full photo" onPointerDown={e=>{start.current=e.clientX;drag.current=false;e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerUp={e=>{const dx=e.clientX-start.current;if(Math.abs(dx)>40){drag.current=true;move(dx<0?1:-1)}}}
    onClick={e=>{if(!drag.current||!e.detail)open(i)}}>
    <img draggable={false} {...carouselImage(p.src,425)} fetchPriority="high" decoding="async" alt={p.caption}
      onError={()=>setRows(r=>(r??fallback).filter(x=>x.key!==p.key))}/>
    {n>1&&<span>{i+1} / {n}</span>}
   </button>
   <div className="cs-footer"><div><b>{p.caption}</b><small>{label||cityName(city)}{p.day&&" · "+new Date(p.day).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"})}</small></div>
   {n>1&&<><button aria-label="Previous photo" onClick={()=>move(-1)}>‹</button>
   <button aria-label={play?"Pause slideshow":"Play slideshow"} onClick={()=>setPlay(!play)}>{play?"Ⅱ":"▶"}</button>
   <button aria-label="Next photo" onClick={()=>move(1)}>›</button></>}</div>
  </div>
  <Lightbox photos={list} index={zoom!==null&&zoom<n?zoom:null} onIndex={v=>{open(v);if(v!==null)go(v)}}/>
 </div>
}
