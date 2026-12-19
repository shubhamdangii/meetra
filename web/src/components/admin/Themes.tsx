"use client";
import {CityPhotoPicker} from "./CityPhotoPicker";
import {useRef,useState} from "react";
import {effective,months,themes,original,valid,type Setting,type ThemeMode} from "@/lib/site-themes";
import {typeCover} from "@/lib/events";
import {responsiveImage} from "@/lib/responsive-images";
import {Charm,colors} from "../themes/Artwork";
import {useTheme} from "../themes/useTheme";
import {useCall} from "./shared";
import "./themes.css";

const modes:ThemeMode[]=["default","automatic","manual"];
const label=(mode:ThemeMode)=>mode[0].toUpperCase()+mode.slice(1);
export function AdminThemes(){
  const {setting,date,month,failed,refresh,saved}=useTheme();
  const [draft,edit]=useState<Setting|null>(null);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const call=useCall();
  const [message,say]=useState("");
  const choice=draft??setting??original;
  const number=effective(choice,date.month);
  const theme=number?themes[number-1]:null;
  const stale=draft && setting && draft.revision!==setting.revision;
  const dirty=setting && (choice.mode!==setting.mode || choice.month!==setting.month);
  function choose(mode:ThemeMode,pick?:number){
    say("");
    edit({mode,month:mode==="manual"?(pick??number??date.month):null,revision:choice.revision});
  }
  async function save(next:Setting){
    if(lock.current || !setting || stale || failed)return;
    lock.current=true;setBusy(true);say("");
    try {
      const result=await call<Setting>("admin_set_homepage_theme",{p_mode:next.mode,p_month:next.month,p_revision:setting.revision});
      if(valid(result)){
        saved(result); edit(null); say("Saved on staging. Open homepages update automatically.");
      }else{
        say("Save not confirmed. Check the active theme before retrying.");
        await refresh();
      }
    } finally {lock.current=false;setBusy(false);}
  }
  if(!setting)return <div role="status">{failed?"Theme settings unavailable.":"Loading theme settings…"} {failed&&<button className="btn btn-white" onClick={refresh}>Retry</button>}</div>;
  return <section className="mg-themes" aria-label="Homepage themes">
    <div className="mt-live">
      <div><small>STAGING · ALL CITIES</small><h2>Homepage theme</h2>
        <p aria-live="polite">Active · {label(setting.mode)} · <b>{month?themes[month-1].name:"Original Minglos"}</b></p>
      </div>
      <a href={(process.env.NEXT_PUBLIC_BASE_PATH??"")+"/"} target="_blank" rel="noopener">Open homepage ↗</a>
    </div>
    <div className="mt-mode" role="group" aria-label="Theme mode">
      {modes.map(m=><button key={m} type="button" aria-pressed={choice.mode===m} disabled={busy} onClick={()=>choose(m)}>{label(m)}</button>)}
    </div>
    <p className="mt-tip">{choice.mode==="automatic"?
      `Follows the calendar at midnight IST. Next up on 1 ${months[date.month%12]} · ${themes[date.month%12].name}.`:
      choice.mode==="manual"?"Pick any month. Your choice stays until you change it.":"Keeps the original Minglos design all year. No automatic changes."}</p>
    <div className="mt-preview" style={colors(number)} aria-label="Theme preview">
      <div><small>PREVIEW · {theme?theme.name.toUpperCase():"ORIGINAL"}</small>
        <h3>swap <s>scrolling</s><br/>for <i>{theme?.phrase??"board games"}.</i></h3>
        <span>Explore meetups ↗</span></div>
      <div className="mt-prints" aria-hidden="true">
        {(theme?.ideas??["Boards & Chai","Run & Coffee","Book Swap"]).slice(0,3).map(type=>{
          const src=typeCover(type);
          return <figure key={type}>{src&&<img src={src} {...responsiveImage(src,"100px")} alt=""/>}<figcaption>{type}</figcaption></figure>;
        })}
        {number&&<Charm month={number}/>}
      </div>
    </div>
    <div className="mt-library"><h3>Monthly collection</h3><p>Tap a design to preview it in Manual mode.</p></div>
    <div className="mt-grid" role="group" aria-label="Monthly themes">
      {themes.map((t,index)=><button type="button" key={t.name} style={colors(index+1)} aria-pressed={number===index+1} disabled={busy} onClick={()=>choose("manual",index+1)}>
        <span className="mt-art"><Charm month={index+1}/>{month===index+1&&<small>Active</small>}</span>
        <span className="mt-title">{months[index]}<b>{t.name}</b></span>
      </button>)}
    </div>
    <div className="mt-actions">
      {failed||stale?<p role="alert">{failed?"Connection lost.":"Another admin updated the theme."} <button onClick={()=>{edit(null);say("");void refresh();}}>Reload settings</button></p>:
        <p role="status">{message||(dirty?"Preview only · "+(theme?.name??"Original Minglos"):"Active settings saved")}</p>}
      <div>
        <button className="btn btn-white" disabled={busy||!!stale||failed||(!dirty&&setting.mode==="default")} onClick={()=>{
          if(setting.mode==="default"){edit(null);say("");}else void save(original);
        }}>Restore default</button>
        <button className="btn btn-sun" disabled={busy||!!stale||failed||!dirty} onClick={()=>void save(choice)}>{busy?"Applying…":"Apply theme"}</button>
      </div>
    </div>
    <CityPhotoPicker setting={setting} saved={saved}/>
  </section>;
}
