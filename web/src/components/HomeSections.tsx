"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { bookingState, cityName, eventPhase, eventSeriesKey, eventUrl, fmtDay, fmtTime, startsAt, runningCover, typeCover, type MeetEvent } from "@/lib/events";
import type { LandingDay } from "@/lib/landing-carousel";
import type { PlanCount } from "@/lib/eventMedia";
import { sessionId } from "@/lib/discover-catalog";
import { eventShareContent, shareEventText } from "@/lib/event-sharing";
import { responsiveImage } from "@/lib/responsive-images";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { usePublicContentPaths } from "./PublicEventLinks";
import { TicketCard, ticketFacts } from "./ApprovedMinglosUi";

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
    const form=e.currentTarget as HTMLFormElement;
    const answers=new FormData(form);
    const area=String(answers.get("area")||"").trim();
    if(!area){setMessage("Enter an area or neighbourhood.");return}
    const title=value.trim().replace(/\s+/g," ");
    if(title.length<3){setMessage("Enter at least three characters.");input.current?.focus();return}
    if(!city||city==="all"){setMessage("Choose your city first.");return}
    if(!client){setMessage("Requests are unavailable right now.");return}
    setBusy(true);setMessage("");
    try{
      const {error}=await client.rpc("submit_plan_idea",{p_city:city,p_title:title,p_description:["Area: "+area,"Group: "+answers.get("size"),"Vibe: "+answers.get("vibe"),String(answers.get("note")||"").trim()].filter(Boolean).join("\n"),p_best_time:answers.get("time")||null,p_device:sessionId(session?.user.id??"visitor")});
      if(error)throw error;
      setMessage("Idea sent for "+cityName(city)+". Thanks!");setValue("");form.reset();
    }catch{setMessage("Couldn’t send your idea. Please try again.");}
    finally{setBusy(false)}
  }
  return <section id="request-plan"><h2>Request your plan</h2><p>{city && city!=="all" ? "Planning for "+cityName(city) : "Choose your city first"}</p>
    <div className="moods-grid">{activities.map(([name,icon,title],index)=><button type="button" disabled={busy} key={name} aria-pressed={title===value} onClick={()=>{setValue(title);setMessage("");input.current?.focus({preventScroll:true})}}><span aria-hidden="true">{icon}<img className="mood-picture" src={moodCover(index)} {...responsiveImage(moodCover(index),"(max-width: 639px) 21vw, 120px")} alt="" loading="lazy" decoding="async" /></span>{name}</button>)}</div>
    <form key={city} className="idea-form" onSubmit={send}><label>What would you like to do?<input required ref={input} disabled={busy} aria-label="Your plan idea" value={value} onChange={e=>{setValue(e.target.value);setMessage("")}} placeholder="Or say it: football at night" maxLength={80}/></label>
      <label>Area in {city && city!=="all"?cityName(city):"your city"}<input name="area" required maxLength={70} placeholder="Neighbourhood or landmark"/></label>
      <label>When?<select name="time"><option value="">Flexible</option><option value="weekday_evening">Weekday evening</option><option value="weekend">Weekend</option><option value="late_night">Late night</option></select></label>
      <label>Group size<select name="size"><option>Any size</option><option>2–5 people</option><option>6–10 people</option><option>11+ people</option></select></label>
      <label>Vibe<select name="vibe"><option>Relaxed</option><option>Active</option><option>Creative</option><option>Surprise me</option></select></label>
      <label>Anything else? (optional)<input name="note" maxLength={250} placeholder="Budget, venue or other preferences"/></label><button disabled={busy || !city || city==="all"}>{busy?"Sending…":"Request"}</button></form>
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
            : capacity!==undefined?capacity+" spots total":"Taking requests"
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
        const mobileGroup = open && capacity!==undefined && mobileStatus !== "Join the waitlist" && !mobileStatus.endsWith("Join the waitlist") ? mobileStatus+" · "+capacity+" spots total" : mobileStatus;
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
