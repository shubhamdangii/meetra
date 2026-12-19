"use client";
import {useEffect,useState} from "react";
import {useApp} from "../AppProvider";
import {useCall} from "./shared";
import {cityPhotos,type Shot} from "@/lib/cityPhotos";
import {responsiveImage} from "@/lib/responsive-images";
import {valid,type Setting} from "@/lib/site-themes";

export function CityPhotoPicker({setting,saved}:{setting:Setting;saved:(s:Setting)=>void}){
 const {cities,city}=useApp(),call=useCall();
 const [slug,choose]=useState(city),[photos,set]=useState<Shot[]|null>(null);
 const [keys,select]=useState<string[]|null>(null),[busy,wait]=useState(false);
 const [message,say]=useState(""),[retry,reload]=useState(0);
 const selected=slug||city;
 useEffect(()=>{
   let live=true;
   set(null);say("");
   const manual=setting.photo_order?.[selected];
   select(manual??null);
   cityPhotos(selected,true).then(rows=>{
     if(!live)return;
     set(rows);
     if(manual)select(manual.filter(k=>rows.some(p=>p.key===k)));
   }).catch(()=>{if(live)say("Could not load the city album.")});
   return ()=>{live=false};
 },[selected,setting.revision,retry]);
 async function save(){
   wait(true);
   const data=await call<Setting>("admin_set_city_carousel",{p_city:selected,p_revision:setting.revision,p_keys:keys??[]},"Homepage photos saved");
   if(data&&valid(data))saved(data);
   wait(false);
 }
 return <section className="cs-admin" aria-label="Homepage photos">
  <h3>Homepage photos</h3>
  <select aria-label="Photo city" disabled={busy} value={selected} onChange={e=>choose(e.target.value)}>
    {cities.map(c=><option key={c.slug} value={c.slug}>{c.name}</option>)}
  </select>
  <div className="mt-mode">
   <button disabled={busy} aria-pressed={!keys} onClick={()=>select(null)}>Automatic</button>
   <button disabled={busy||!photos?.length} aria-pressed={!!keys} onClick={()=>select(keys??[])}>Manual</button>
  </div>
  {message?<button onClick={()=>reload(retry+1)}>{message} Retry</button>:!photos?<p>Loading photos…</p>:<>
   <p>{!photos.length?"No public photos yet. Existing meetup cards will stay visible.":keys?"Choose up to five in order. First is the cover. Tap again to remove.":"Show up to five recent event photos automatically."}</p>
   <div className="cs-options">{(keys?photos:photos.slice(0,5)).map((p,i)=>{
     const ix=keys?.indexOf(p.key)??i;
     return <button key={p.key} disabled={!keys||busy||(ix<0&&keys.length>=5)} aria-pressed={ix>=0}
       onClick={()=>select(ix>=0?keys!.filter(k=>k!==p.key):[...keys!,p.key])}>
       <img loading="lazy" decoding="async" src={p.src} {...responsiveImage(p.src,"140px")} alt={p.caption+" photo "+(i+1)}/>
       {ix>=0&&<span>{ix+1}</span>}
     </button>
   })}</div>
   <button className="btn btn-sun" disabled={busy||keys?.length===0} onClick={save}>{busy?"Saving…":"Save homepage photos"}</button>
  </>}
 </section>
}
