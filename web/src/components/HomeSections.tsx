"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { bookingState, cityName, eventPhase, eventSeriesKey, eventUrl, fmtDay, fmtTime, startsAt, runningCover, typeCover, type MeetEvent } from "@/lib/events";
import type { LandingDay } from "@/lib/landing-carousel";
import type { PlanCount } from "@/lib/eventMedia";
import { discoverPlans, sessionId } from "@/lib/discover-catalog";
import { eventShareContent, shareEventText } from "@/lib/event-sharing";
import { bhilwaraMeetupPhotos, eventAlbumPhotos, GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { carouselImage, responsiveImage } from "@/lib/responsive-images";
import { useFeaturedReviews } from "@/lib/publicData";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { usePublicContentPaths } from "./PublicEventLinks";
import { useHostedMemories } from "./Diary";
import { Gallery } from "./fx";
import { TicketCard, ticketFacts } from "./ApprovedMinglosUi";

const music = eventAlbumPhotos(GOURANSH_LIVE_PLAN_REF);
const pictures = [...music, ...bhilwaraMeetupPhotos];
// Reuse existing Minglos activity illustrations. The phone tiles use the
// images, while the established tablet and desktop emoji tiles stay unchanged.
const moodCovers = ["smash-and-chai","boards-and-chai","home-cinema","karaoke-chaos","street-food-walk","2am-deep-talks","craft-and-chill","sunrise-trek"];
const moodCover = (index:number) => (process.env.NEXT_PUBLIC_BASE_PATH??"")+"/images/template-covers/"+moodCovers[index]+"/1.webp";
const activities = [
  ["Sport","🏸","Badminton","sports"],["Games","🎲","Board games","games"],
  ["Movies","🍿","Movie night","film"],["Party","🎤","Karaoke night","night"],
  ["Food","🥟","Street food walk","food"],["Deep talks","☕","Chai and conversations","chai"],
  ["Make","🎨","Painting workshop","art"],["Outdoors","⛺","Weekend trek","outing"],
];

function StoryRail({right=false}:{right?:boolean}) {
  const [index,setIndex] = useState(right ? 8 : 0);
  const [paused,setPaused] = useState(false);
  const step = (n:number) => setIndex(i=>(i+n+pictures.length)%pictures.length);
  useEffect(()=>{
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const wide = matchMedia("(min-width: 1100px)");
    if (paused) return;
    const t=setInterval(()=>{if(!document.hidden && !motion.matches && wide.matches)step(1);},right?5600:4800);
    return ()=>clearInterval(t);
  },[paused,right]);
  const words=right?["a game night","new faces","a sunrise trek","a chai break","live music","a long walk"]:["doomscrolling","the group chat","the usual","one more reel","the sofa","WFH blues"];
  return <aside aria-label={right?"Right photo carousel":"Left photo carousel"} className={'story-rail '+(right?'east':'west')}
    onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocus={()=>setPaused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPaused(false)}}>
    <div className="polaroids">
      <div className="mini-prints">{[1,2,3,4,5,6].map(n=><button key={n} aria-label={'Show photo '+((index+n)%pictures.length+1)} onClick={()=>step(n)}><img alt="" src={pictures[(index+n)%pictures.length]} {...responsiveImage(pictures[(index+n)%pictures.length],"68px")} /></button>)}</div>
      <Link href={index<music.length?'/past/?diary='+GOURANSH_LIVE_PLAN_REF:'/past/'} className="print" key={index}>
        <img src={pictures[index]} alt="" {...responsiveImage(pictures[index],"140px")}/>
        <b>{index<music.length?"Gouransh Is Live":"Minglos meetups"}</b><small>Bhilwara · Memories</small>
      </Link>
    </div>
    <button className="story-words" onClick={()=>step(right?-1:1)} aria-label={right?"Previous memory":"Next memory"}>
      <span aria-hidden="true">{right?"←":"→"}</span>
      {[-2,-1,0,1,2].map(n=><span key={n} aria-hidden="true">{words[(index+n+words.length)%words.length]}</span>)}
    </button>
  </aside>;
}
export function SideStories(){return <div className="side-stories"><StoryRail/><StoryRail right/></div>}

export function PeopleStrip({events,canRequest}:{events:MeetEvent[];canRequest:boolean}) {
  const {city}=useApp();
  const {data:reviews}=useFeaturedReviews(city);
  const [table,setTable]=useState(false);
  const {events:paths}=usePublicContentPaths();
  const prompts=[
    ["Coming solo? Start with a table game.","Games","/events/?cat=games","Boards & Chai"],
    ["Swap a quiet Sunday for a chai walk.","Outdoors","/events/?cat=outing","Sunrise Trek"],
    ["Meet someone over a shared plate.","Food","/events/?cat=food","Street Food Walk"],
    ["Make something with your hands.","Creative","/events/?cat=art","Cake Painting"],
    ["Pick a song. Find your chorus.","Music","/events/?cat=music","Karaoke Chaos"],
  ].map(([text,by,href,type])=>({text,by,href,images:[typeCover(type)].filter((src):src is string=>!!src)}));
  const notes=reviews.filter(r=>r.comment?.trim()).map(r=>({text:'“'+r.comment+'”',by:r.first_name,href:paths[r.plan_ref]??eventUrl(r.plan_ref),images:eventAlbumPhotos(r.plan_ref).slice(0,3)}));
  const rows=table?events.slice(0,10).map(e=>({text:e.title,by:fmtDay(e.date)+' · '+e.time,href:paths[e.id]??eventUrl(e),images:[e.image||typeCover(e.eventType)].filter((src):src is string=>!!src)})):[...notes,...prompts.slice(0,Math.max(0,5-notes.length))];
  return <section className="people-strip">
    <div className="people-toggle">{["Table","People"].map((name,i)=><button key={name} aria-pressed={table===(i===0)} onClick={()=>setTable(i===0)}>{name}</button>)}</div>
    {rows.length?<Gallery label={table?"Open plans":"Community"} auto={5000} key={String(table)+rows.length}>
      {rows.map(({text,by,href,images},i)=><Link key={i} href={href} className="story-note">
        <span>{text}</span>
        {images.length>0&&<div className="story-art" aria-hidden="true">{images.map(pic=><img key={pic} src={pic} {...responsiveImage(pic,"86px")} alt=""/>)}</div>}
        <small>{by}</small><b>{table||i<notes.length?"View plan":"Explore"} ›</b>
      </Link>)}
    </Gallery>:<p>No events in the next 7 days. {canRequest?<a href="#request-plan">Request a plan</a>:<Link href="/events/">Explore all dates</Link>}</p>}
  </section>;
}

export function PlanActions({event}:{event:MeetEvent}) {
  const {isSaved,toggleSave,toast}=useApp();
  const saved=isSaved(event.id);
  return <div className="tile-actions">
    <button aria-label={'Share '+event.title} onClick={async()=>{
      const content=eventShareContent(event);
      const result=await shareEventText(content.text);
      if(result==="copied")toast("Plan copied");
      if(result==="manual")window.prompt("Copy this plan link",content.url);
    }}><svg viewBox="0 0 24 24"><path d="M12 15V3m-5 5 5-5 5 5M6 11H4v10h16V11h-2"/></svg></button>
    <button aria-label={(saved?"Unsave ":"Save ")+event.title} aria-pressed={saved} onClick={()=>toggleSave(event.id)}><svg viewBox="0 0 24 24"><path d="M12 21S2 15 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 7-10 13-10 13Z"/></svg></button>
  </div>;
}

export function RequestPlan(){
  const {city}=useApp();
  const {client,session}=useAuth();
  const [value,setValue]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const input=useRef<HTMLInputElement>(null);
  async function send(e:React.FormEvent){
    e.preventDefault();
    if(busy)return;
    const title=value.trim().replace(/\s+/g," ");
    if(title.length<3){setMessage("Enter at least three characters.");input.current?.focus();return}
    if(!city||city==="all"){setMessage("Choose your city first.");return}
    if(!client){setMessage("Requests are unavailable right now.");return}
    setBusy(true);setMessage("");
    try{
      const {error}=await client.rpc("submit_plan_idea",{p_city:city,p_title:title,p_description:null,p_best_time:null,p_device:sessionId(session?.user.id??"visitor")});
      if(error)throw error;
      setMessage("Idea sent for "+cityName(city)+". Thanks!");setValue("");
    }catch{setMessage("Couldn’t send your idea. Please try again.");}
    finally{setBusy(false)}
  }
  return <section id="request-plan"><h2>Request your plan</h2><p>Missing something? Pick a mood or tell us your idea.</p>
    <div className="moods-grid">{activities.map(([name,icon,title],index)=><button type="button" disabled={busy} key={name} aria-pressed={title===value} onClick={()=>{setValue(title);setMessage("");input.current?.focus({preventScroll:true})}}><span aria-hidden="true">{icon}<img className="mood-picture" src={moodCover(index)} {...responsiveImage(moodCover(index),"(max-width: 639px) 21vw, 120px")} alt="" loading="lazy" decoding="async" /></span>{name}</button>)}</div>
    <form onSubmit={send}><input ref={input} disabled={busy} aria-label="Your plan idea" value={value} onChange={e=>{setValue(e.target.value);setMessage("")}} placeholder="Or say it: football at night" maxLength={80}/><button disabled={busy}>{busy?"Sending…":"Request"}</button></form>
    <div role="status">{message}</div>
  </section>;
}

const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "long" });
const shortPlanDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

export function WeeklySchedule({days,counts,now}:{days:LandingDay[];counts:ReadonlyMap<string,PlanCount>;now:number}){
  const {events:paths}=usePublicContentPaths();
  const {upcoming} = useApp();
  const weekEvents = days.flatMap(group => group.events);
  return <section id="weekly-schedule" className="weekly-schedule" aria-labelledby="weekly-schedule-title">
    <h2 className="week-schedule-title" id="weekly-schedule-title">Events by day</h2>
    {days.map(group=><section className="week-day" key={group.day} aria-labelledby={"week-day-"+group.day}>
      <h3 className="week-day-heading" id={"week-day-"+group.day}>{group.day===0?"Today":group.day===1?"Tomorrow":weekday.format(group.date)} <span>{fmtDay(group.date)}</span></h3>
      <ul className="week-events">{group.events.map(event=>{
        const cover=runningCover(event)||event.image||typeCover(event.eventType);
        const open=bookingState(event,now)==="open";
        const live=eventPhase(event,now)==="live";
        const booked=counts.get(event.id)?.approved_seats;
        const capacity=Number.isFinite(event.seats)&&event.seats>0?event.seats:undefined;
        const status=open
          ? booked!==undefined&&capacity!==undefined
            ? booked>=capacity?"Join the waitlist":booked+" booked · "+Math.max(0,capacity-booked)+" seats left"
            : capacity!==undefined?"Planned for "+capacity:"Taking requests"
          : live?"Live · booking closed":"Booking closed";
        const repeatEvents = open ? weekEvents.filter(other => other.id !== event.id && bookingState(other,now)==="open" && eventSeriesKey(other)===eventSeriesKey(event) && fmtDay(other.date)!==fmtDay(event.date)) : [];
        const repeats = repeatEvents.map(other => fmtDay(other.date));
        const mobileRepeats = open ? [...new Set(upcoming.filter(other => other.id !== event.id && other.day>=0 &&
          bookingState(other,now)==="open" && eventSeriesKey(other)===eventSeriesKey(event) && fmtDay(other.date)!==fmtDay(event.date))
          .sort((a,b)=>a.day-b.day).map(other => shortPlanDate.format(other.date)))] : [];
        const dateLabel = group.day===0?"Today":group.day===1?"Tomorrow":shortPlanDate.format(event.date);
        const start = startsAt(event);
        const startLabel = Number.isFinite(+start) ? fmtTime(start).replace(/:00(?= )/,"") : event.time.replace(/\s+/g," ").trim();
        const mobileStatus = !open ? status
          : booked!==undefined && capacity!==undefined && booked>=capacity ? (live?"Live · Join the waitlist":"Join the waitlist")
          : live ? "Live"
          : "Group forming";
        const mobileGroup = open && capacity!==undefined ? mobileStatus+" · Planned for "+capacity : mobileStatus;
        const facts = ticketFacts(event);
        return <li key={event.id}>
          <TicketCard href={paths[event.id]??eventUrl(event)} title={event.title} image={cover} fallback={event.emoji}
            date={event.date} time={facts.time} price={facts.price} venue={facts.place} host={facts.host} fee={facts.fee} audience={facts.audience} description={facts.description}
            repeatDates={repeats} status={(live&&open?"Live · ":"")+status} capacity={capacity} open={open}
            mobileDetails={{when:[dateLabel,startLabel].filter(Boolean).join(", "),venue:event.area?.replace(/\s+/g," ").trim()||cityName(event.city),repeats:mobileRepeats,status:mobileGroup}}/>
        </li>;
      })}</ul>
    </section>)}
    <div className="week-explore"><Link href="/events/" prefetch={false}>Explore all events <span aria-hidden="true">→</span></Link></div>
  </section>;
}

type Tile={title:string; image:string|null; href:string; detail:string; event?:MeetEvent; past?:boolean};
function Shelf({title,caption,href,tiles,wide=false}:{title:string;caption:string;href:string;tiles:Tile[];wide?:boolean}){
  if(!tiles.length)return null;
  return <section className={'feed-row'+(wide?' city-row':'')} id={wide?'around-city':undefined}>
    <div className="feed-heading"><div><h2>{title}</h2><p>{caption}</p></div><Link href={href}>See all</Link></div>
    <Gallery label={title}>{tiles.slice(0,12).map((tile,i)=><article key={tile.href+i}>
      <Link href={tile.href} prefetch={false}>
        <div className="feed-image">{tile.image?<img loading="lazy" src={carouselImage(tile.image)} alt="" draggable={false}/>:<span>{tile.event?.emoji??"✦"}</span>}
          {tile.past&&<small>Happened</small>}</div>
        <strong>{tile.title}</strong><small>{tile.detail}</small>
      </Link>
      {tile.event&&<PlanActions event={tile.event}/>}
    </article>)}</Gallery>
  </section>
}

export function PlanShelves({afterShelves}:{afterShelves?:ReactNode}){
  const {city}=useApp();
  const {rows}=useHostedMemories(city || undefined);
  const ideas=useMemo(()=>discoverPlans(city),[city]);
  const suggestions=ideas.map(p=>({title:p.title,detail:"Plan idea · Discover",image:p.image||typeCover(p.type),href:"/swipe/?idea="+encodeURIComponent(p.id)}));
  const past:Tile[]=(rows??[]).filter(r=>r.cover).map(r=>({title:r.title,detail:new Date(r.starts_at).toLocaleDateString("en-IN",{day:"numeric",month:"short",timeZone:"Asia/Kolkata"}),image:r.cover,href:"/past/?diary="+encodeURIComponent(r.plan_ref),past:true}));
  const cityIdeas=suggestions.filter((_,i)=>["outing","food","art","trips","sports"].includes(ideas[i].category));
  return <>
    <Shelf title="Everyone wanted in" caption="A look back at hosted meetups." href="/past/" tiles={past.length?past:[{title:"Gouransh Is Live",image:music[0],detail:"Bhilwara · 6 Dec",past:true,href:"/past/?diary="+GOURANSH_LIVE_PLAN_REF},{title:"Bhilwara meetups",image:bhilwaraMeetupPhotos[0],detail:"Community photos",past:true,href:"/past/"}]}/>
    <Shelf wide title="More to do around the city" caption={"Explore ideas for "+cityName(city)+"."} href="/swipe/" tiles={cityIdeas.length?cityIdeas:suggestions}/>
    {afterShelves}
    <section className="feed-end"><h2>That’s all for now</h2><p>Help us pick what happens next.</p><Link href="/swipe/">Swipe to choose a plan →</Link></section>
  </>;
}
