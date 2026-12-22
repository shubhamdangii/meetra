"use client";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {preload} from "react-dom";
import {afterWindowLoad} from "@/lib/after-window-load";
import {cityName} from "@/lib/events";
import {localShots,cityPhotos,selectShots,landingShots,publicDiaryCovers,type LandingShot,type Shot} from "@/lib/cityPhotos";
import {responsiveImage,carouselImage as thumbnail} from "@/lib/responsive-images";
function carouselImage(src:string,width:number){
 const attrs=responsiveImage(src,"(max-width:600px) min(297px, calc(92vw - 45px)), "+width+"px");
 if(!attrs.srcSet)return {src};
 // Preview resolution is capped at 720px; the lightbox uses the original photo.
 const choices=attrs.srcSet.split(", ").filter(item=>parseInt(item.slice(item.lastIndexOf(" ")+1),10)<=720);
 return choices.length?{src:thumbnail(src),srcSet:choices.join(", "),sizes:attrs.sizes}: {src,...attrs};
}
import {Lightbox} from "./Photos";
import "./city-carousel.css";

export function CityCarousel({city,initial,initialRows,liveCitySlugs,revision,order,children}:{city:string;initial:boolean;initialRows?:Shot[];liveCitySlugs:string[];revision?:number;order?:string[];children:ReactNode}){
 const [rows,setRows]=useState<Shot[]|null>(initialRows??null);
 const [diaries,setDiaries]=useState<LandingShot[]>([]);
 const [failed,setFailed]=useState<string[]>([]);
 const [index,go]=useState(0),[zoom,open]=useState<number|null>(null);
 const [play,setPlay]=useState(false),[visible,show]=useState(false);
 const [readySrc,setReadySrc]=useState<string>();
 const photo=useRef<HTMLImageElement>(null);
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
 const list=useMemo(()=>{
   const curated=city ? selectShots(rows??localShots(city),order).map(shot=>({...shot,city})) : [];
   return landingShots(city,liveCitySlugs,curated,diaries).filter(shot=>!failed.includes(shot.src));
 },[city,liveCitySlugs,rows,order,diaries,failed]);
 useEffect(()=>{
   let active=true;
   const cancel = afterWindowLoad(() => {
     void publicDiaryCovers().then(shots=>{if(active)setDiaries(shots)}).catch(()=>{});
   });
   return ()=>{active=false;cancel()};
 },[revision]);
 const n=list.length,i=n?index%n:0,p=list[i];
 const source=p?.src,nextSource=n>1?list[(i+1)%n].src:undefined;
 const firstPreview=useMemo(()=>source?carouselImage(source,425):undefined,[source]);
 const photoDay=p?.day;
 const displayDay=useMemo(()=>photoDay?new Date(photoDay).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"}):"",[photoDay]);
 // React emits the responsive preload in the exported HTML, before hydration.
 if(initial&&firstPreview)preload(firstPreview.src,{as:"image",imageSrcSet:firstPreview.srcSet,imageSizes:firstPreview.sizes,fetchPriority:"high"});
 useEffect(()=>{
   const image=photo.current;
   if(!image||!source)return;
   let active=true;
   const ready=()=>{
     void image.decode().catch(()=>{ /* A loaded image may still be paintable after a decode rejection. */ }).then(()=>{
       if(active&&image.naturalWidth>0)setReadySrc(source);
     });
   };
   if(image.complete)ready();
   else image.addEventListener("load",ready,{once:true});
   return ()=>{active=false;image.removeEventListener("load",ready);};
 },[source]);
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
   // The selected city photo is primary hero content. Start its lookup as soon
   // as the city is known; the local cover remains visible while it resolves.
   // Only the secondary cross-city diary fetch waits until after window load.
   load();document.addEventListener("visibilitychange",load);
   return ()=>{active=false;document.removeEventListener("visibilitychange",load)};
 },[city,initial,revision??0]);
 useEffect(()=>{go(0);open(null)},[revision]);
 useEffect(()=>{
   if(!source||readySrc!==source||!nextSource||!visible||!play||zoom!==null)return;
   const nextImage=new Image();
   nextImage.fetchPriority="low";
   const preview=carouselImage(nextSource,425);
   if(preview.sizes&&preview.srcSet){
     nextImage.sizes=preview.sizes;
     nextImage.srcset=preview.srcSet;
   }
   nextImage.src=preview.src;
   // Keep the current photo on screen when the next download takes longer than a turn.
   const id=setInterval(()=>{if(nextImage.complete&&!document.hidden&&!root.current?.querySelector(":focus-visible")&&!(matchMedia("(hover: hover)").matches&&root.current?.matches(":hover")))go(x=>(x+1)%n)},6500);
   return ()=>clearInterval(id);
 },[n,play,visible,zoom,i,source,readySrc,nextSource]);
 if(!p)return <div className="cs-original">{children}</div>;
 const move=(delta:number)=>{go((i+delta+n)%n)};
 return <div ref={root} className={"swap-art cityshot"+(initial?" cs-first-visit":"")} role="region" aria-label="Meetup photos from all cities"
   onKeyDown={e=>{if(zoom===null&&["ArrowRight","ArrowLeft"].includes(e.key))move(e.key==="ArrowRight"?1:-1)}}>
  <div className="cs-print">
   <button className="cs-pic" aria-label="Open full photo" onPointerDown={e=>{start.current=e.clientX;drag.current=false;e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerUp={e=>{const dx=e.clientX-start.current;if(Math.abs(dx)>40){drag.current=true;move(dx<0?1:-1)}}}
    onClick={e=>{if(!drag.current||!e.detail)open(i)}}>
    <img key={p.src} ref={photo} width={425} height={300} draggable={false} {...firstPreview} fetchPriority={index===0?"high":"low"} decoding="async" alt={p.caption}
      onError={()=>setFailed(previous=>[...previous,p.src])}/>
   </button>
   <div className="cs-footer">
    <div><b title={p.caption}>{/^Jibhi\s*(?:&|and|[-–])\s*Shoja\b/i.test(p.caption) ? "Jibhi & Shoja" : p.caption}</b><small>{cityName(p.city)}</small></div>
    {p.day && <time className="cs-date" dateTime={p.day}>{displayDay}</time>}
   </div>
  </div>
  <Lightbox photos={list} index={zoom!==null&&zoom<n?zoom:null} onIndex={v=>{open(v);if(v!==null)go(v)}}/>
 </div>
}
