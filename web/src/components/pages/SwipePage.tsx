"use client";
import { AnimatePresence, motion, useDragControls, useMotionValue, useReducedMotion, useTransform, type PanInfo } from "framer-motion";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { bookingState, cityName, EVENT_TYPES, eventUrl, ideaRef, priceLabel, priceShort, relDay, TEMPLATE_TYPE, typeImages } from "@/lib/events";
import { TEMPLATES } from "@/lib/data";
import { store } from "@/lib/store";
import styles from "./SwipePage.module.css";

type Direction = "right" | "left";
type Plan = { id: string; title: string; image: string | null; description: string; steps: string[]; price: string; place: string; time: string; tags: string[]; href?: string; type: string };
type Choice = { direction: Direction; source: "gesture" | "button" };
type Count = { plan_ref: string; positive_votes: number };
const memoryIds = new Map<string, string>();
function sessionId(scope: string) {
  const key = `minglos-discover-device-${scope}`;
  let id = store.get<string>(key, "") || memoryIds.get(key);
  const guestKey = "minglos-discover-device-visitor";
  const guest = store.get<string>(guestKey, "");
  if (!id && scope !== "visitor" && guest && !store.get<string>(`minglos-device-owner-${guest}`, "")) id = guest;
  if (scope === "visitor" && id && store.get<string>(`minglos-device-owner-${id}`, "")) id = undefined;
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) id = crypto.randomUUID();
  if (scope !== "visitor") store.set(`minglos-device-owner-${id}`, scope);
  memoryIds.set(key, id); store.set(key, id); return id;
}

function Card({ plan, busy, votes, onSwipe, create }: { plan: Plan; busy: boolean; votes: number; onSwipe: (d: Direction) => void; create: () => void }) {
  const [flipped, setFlipped] = useState(false);
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-180, 180], [-9, 9]);
  const yes = useTransform(x, [25, 100], [0, 1]);
  const no = useTransform(x, [-100, -25], [1, 0]);
  const controls = useDragControls();
  const reduced = useReducedMotion();
  const flip = () => { x.set(0); setFlipped(v => !v); };
  function dragEnd(_: unknown, info: PanInfo) {
    if (busy) return;
    if (Math.abs(info.offset.x) >= 85 || (Math.abs(info.velocity.x) > 650 && Math.abs(info.offset.x) > 20)) onSwipe(info.offset.x > 0 ? "right" : "left");
  }
  return <motion.article className={styles.card} style={{ x, rotate }} drag={busy ? false : "x"} dragControls={controls} dragListener={false}
    dragConstraints={{ left: 0, right: 0 }} dragElastic={0.8} dragSnapToOrigin onDragEnd={dragEnd}
    onDragStartCapture={e => e.preventDefault()} onPointerDown={e => {
      if (!busy && !(e.target as HTMLElement).closest("button,a,[data-scroll]")) controls.start(e);
    }} aria-label={`${plan.title} plan card`}>
    <motion.div className={styles.flipper} animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: reduced ? 0 : .4 }}>
      <div className={styles.face} aria-hidden={flipped} inert={flipped}>
        <div className={styles.photo}>{plan.image ? <img src={plan.image} alt={plan.title} draggable={false} /> : <span>✦</span>}<span className={styles.photoLabel}>{plan.href ? "Upcoming plan" : "Make it happen"}</span></div>
        <div className={styles.body}><p className={styles.meta}>{plan.place} · {plan.time}</p><h2>{plan.title}</h2><p className={styles.summary}>{plan.description}</p>
          <div className={styles.cardFoot}><span>♥ {votes} swipe{votes === 1 ? "" : "s"}</span><span>{plan.price}</span></div>
          <div className={styles.cardButtons}><button onClick={flip} disabled={busy}>The Plan <span aria-hidden="true">↗</span></button><Link href="/host/?new=1" onClick={create}>Create This ＋</Link></div>
        </div>
      </div>
      <div className={`${styles.face} ${styles.back}`} aria-hidden={!flipped} inert={!flipped}>
        <div className={styles.backHeader}><span className={styles.eyebrow}>The plan</span><button onClick={flip} disabled={busy}>← Back</button></div>
        <div className={styles.details} data-scroll><h2>{plan.title}</h2><p>{plan.description}</p><h3>How it unfolds</h3>
          {plan.steps.length ? <ol>{plan.steps.map((step, i) => <li key={i}>{step}</li>)}</ol> : <p>The host will confirm the schedule when this idea becomes a dated plan.</p>}
          <dl><dt>Per person</dt><dd>{plan.price}</dd><dt>Location</dt><dd>{plan.place}</dd><dt>When</dt><dd>{plan.time}</dd></dl>
          <div className={styles.tags}>{plan.tags.map(t => <span key={t}>{t}</span>)}</div>
          {plan.href && <Link className={styles.eventLink} href={plan.href}>View event & booking details ↗</Link>}
        </div><p className={styles.dragHint}>Swipe this footer to vote, or use the controls below</p>
      </div>
    </motion.div>
    <motion.span className={`${styles.stamp} ${styles.yes}`} style={{ opacity: yes }}>WANT IN</motion.span>
    <motion.span className={`${styles.stamp} ${styles.no}`} style={{ opacity: no }}>PASS</motion.span>
  </motion.article>;
}

export default function SwipePage() {
  const { ready, upcoming, inCity, today, city, isSaved, toggleSave, toast } = useApp();
  const auth = useAuth();
  const scope = auth.session?.user.id ?? "visitor";
  const key = `minglos-discover-choices-v2-${scope}`;
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [history, setHistory] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [direction, setDirection] = useState<Direction>("right");
  const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState<Count[]>([]);
  const [rankError, setRankError] = useState(false);
  const [rankReady, setRankReady] = useState(false);
  const lock = useRef(false);
  const reduced = useReducedMotion();
  const changed = useRef(new Set<string>());
  useEffect(() => {
    let active = true;
    changed.current.clear(); setHistory([]); setLoaded(false);
    const local = store.get<Record<string, Choice>>(key, {}); setChoices(local);
    if (!auth.client) return;
    auth.client.rpc("my_discover_swipes", { p_device: sessionId(scope) }).then(({ data, error }) => {
      if (!active) return;
      if (error) { setMessage("Saved votes could not be loaded. Retrying a swipe will still count only once."); setLoaded(true); return; }
      setChoices(previous => {
        const next = { ...previous };
        for (const row of data ?? []) if (!changed.current.has(row.plan_ref)) next[row.plan_ref] = { direction: row.direction, source: "gesture" };
        store.set(key, next); return next;
      }); setLoaded(true);
    }, () => { if (active) { setLoaded(true); setMessage("Could not load previous votes. Please check your connection."); } });
    return () => { active = false; };
  }, [key, scope, auth.client]);
  useEffect(() => { setHistory([]); setMessage(""); }, [city]);

  const plans = useMemo<Plan[]>(() => {
    if (!city) return [];
    const events = upcoming.filter(inCity).filter(e => bookingState(e) === "open");
    const types = new Set(events.flatMap(e => [e.eventType ?? "", e.title]));
    return [...events.map(e => ({ id: e.id, title: e.title, image: e.image, description: e.blurb, steps: e.steps, price: `${priceShort(e)} · ${priceLabel(e)}`, place: `${e.area ? e.area + ", " : ""}${cityName(city)}`, time: `${relDay(e.date,today)} · ${e.time}`, tags: e.tags, href: eventUrl(e), type: e.eventType || e.title })),
      ...EVENT_TYPES.filter(t => !types.has(t)).sort().map(type => {
        const template = TEMPLATES.find((t: { key: string }) => TEMPLATE_TYPE[t.key] === type);
        return { id: ideaRef(type,city), title: type, image: typeImages(type)[0] ?? null,
          description: template?.blurb ?? `Bring people together for ${type.toLowerCase()}. Swipe right if you want this plan in your city.`,
          steps: template?.steps ?? [], price: "Price to be confirmed", place: cityName(city), time: "Date to be announced", tags: ["Event idea"], type };
      })];
  }, [upcoming,inCity,city,today]);
  const refs = useMemo(() => plans.map(p => p.id), [plans]);
  useEffect(() => {
    let active = true, fetching = false;
    setCounts([]); setRankReady(false); setRankError(false);
    async function refresh() {
      if (!auth.client || fetching || document.visibilityState !== "visible") return;
      fetching = true;
      try {
        const rows: Count[] = [];
        for (let i=0;i<refs.length;i+=300) {
          const { data,error } = await auth.client.rpc("discover_swipe_counts",{p_refs:refs.slice(i,i+300)});
          if (error) throw error;
          rows.push(...(data ?? []).map((r: Count) => ({...r, positive_votes:Number(r.positive_votes)})));
        }
        if (active) { setCounts(rows); setRankError(false); setRankReady(true); }
      } catch { if (active) setRankError(true); }
      finally { fetching = false; }
    }
    void refresh(); const timer=setInterval(refresh,5000);
    document.addEventListener("visibilitychange",refresh);
    return () => { active=false; clearInterval(timer); document.removeEventListener("visibilitychange",refresh); };
  }, [refs,revision,auth.client]);
  const remaining = plans.filter(p => !choices[p.id]);
  const top = remaining[0];
  const topId = useRef(top?.id); topId.current=top?.id;
  function remember(id: string, choice?: Choice) {
    changed.current.add(id);
    setChoices(previous => { const next={...previous}; if(choice) next[id]=choice; else delete next[id]; store.set(key,next); return next; });
  }
  async function decide(id: string, d: Direction, source: Choice["source"]) {
    if (lock.current || topId.current !== id || !loaded) return;
    lock.current=true; setBusy(true); setMessage(source==="gesture" ? "Saving your swipe…" : "");
    try {
      if (source==="gesture") {
        if (!auth.client) throw new Error();
        const {error}=await auth.client.rpc("record_discover_swipe",{p_device:sessionId(scope),p_plan_ref:id,p_direction:d});
        if(error) throw error;
        setRevision(v=>v+1);
      } else if(d==="right" && top?.href && !isSaved(id)) toggleSave(id);
      setDirection(d); remember(id,{direction:d,source}); setHistory(h=>[...h,id]);
      setMessage(source==="gesture" ? d==="right" ? "Right swipe saved. Your vote is counted." : "Passed. No positive vote added." : d==="right" ? "Saved your interest. Swipe gestures determine the ranking." : "Passed. No vote added.");
    } catch { setMessage("Couldn’t save your swipe. Your card is still here. Please try again."); toast("Couldn’t save your swipe. Please try again."); }
    finally { lock.current=false; setBusy(false); }
  }
  async function undo() {
    const id=history.at(-1); if(!id || lock.current) return;
    lock.current=true; setBusy(true);
    try {
      if(choices[id]?.source==="gesture") {
        if(!auth.client) throw new Error();
        const {error}=await auth.client.rpc("record_discover_swipe",{p_device:sessionId(scope),p_plan_ref:id,p_direction:null});
        if(error) throw error; setRevision(v=>v+1);
      }
      remember(id); setHistory(h=>h.slice(0,-1)); setMessage("Last choice undone.");
    } catch { setMessage("Couldn’t undo. Please try again."); }
    finally { lock.current=false;setBusy(false); }
  }
  const ranked=[...counts].filter(r=>r.positive_votes>0).sort((a,b)=>b.positive_votes-a.positive_votes || a.plan_ref.localeCompare(b.plan_ref)).slice(0,5);
  const max=ranked[0]?.positive_votes || 1;
  return <main className={styles.page}>
    <div className={styles.heading}><div><span className={styles.eyebrow}>Discover · {cityName(city)}</span><h1>Find your next <em>yes.</em></h1></div><span className={styles.counter}>{plans.length-remaining.length}/{plans.length}</span></div>
    <p className={styles.intro}>Swipe right to make it wanted. Left to pass.</p>
    <div className={styles.stage} aria-busy={busy}>
      <AnimatePresence mode="wait" custom={direction} initial={false}>
        {ready && loaded && top ? <motion.div key={top.id} className={styles.cardSlot} custom={direction}
          initial={{opacity:0,scale:.97}} animate={{opacity:1,scale:1,x:0}}
          variants={{exit:(d:Direction)=>({opacity:0,x:reduced?0:d==="right"?90:-90,scale:.96})}} exit="exit" transition={{duration:reduced?0:.2}}>
          <Card plan={top} busy={busy} votes={counts.find(r=>r.plan_ref===top.id)?.positive_votes??0} onSwipe={d=>void decide(top.id,d,"gesture")}
            create={()=>{try{sessionStorage.setItem("minglos-discover-create",top.type)}catch{}}}/>
        </motion.div> : <div key="empty" className={styles.empty}>{!ready||!loaded ? "Loading your plans…" : <><span>✦</span><h2>You’re all caught up.</h2><p>Use Undo to revisit your last choice, or explore more plans.</p><Link href="/events/">Explore plans ↗</Link></>}</div>}
      </AnimatePresence>
    </div>
    <div className={styles.actions}>
      <button disabled={busy||!history.length} onClick={()=>void undo()} aria-label="Undo last choice">↶<small>Undo</small></button>
      <button disabled={busy||!top||!loaded} onClick={()=>top&&void decide(top.id,"left","button")} aria-label="Pass this plan" className={styles.pass}>×<small>Pass</small></button>
      <button disabled={busy||!top||!loaded} onClick={()=>top&&void decide(top.id,"right","button")} aria-label="Save interest and next" className={styles.save}>♡<small>Save & next</small></button>
    </div>
    <p className={styles.actionNote}>Buttons save or pass. Only right-swipe gestures add ranking votes.</p>
    <p role="status" className={styles.status}>{message || "Interest only. Swiping never books a seat."}</p>
    <section className={styles.ranking} aria-labelledby="most-wanted">
      <div className={styles.rankHeading}><div><span className={styles.eyebrow}>Chosen by your city</span><h2 id="most-wanted">Most Wanted</h2></div><span className={styles.live}>● Live Top 5</span></div>
      <p className={styles.rankNote}>Ranked by unique right swipes. Updates automatically.</p>
      {rankError && <p role="alert">Counts are temporarily unavailable. <button onClick={()=>setRevision(v=>v+1)}>Retry</button></p>}
      {!rankError&&!rankReady&&<p>Loading the live ranking…</p>}
      {rankReady&&!ranked.length&&<p className={styles.noVotes}>No swipe votes yet. Your next right swipe could start the list.</p>}
      <ol className={styles.rankList}>{ranked.map((row,index)=>{const plan=plans.find(p=>p.id===row.plan_ref);if(!plan)return null;return <li key={row.plan_ref} className={index===0?styles.winner:undefined}>
        <span className={styles.number}>{String(index+1).padStart(2,"0")}</span>{plan.image&&<img src={plan.image} alt="" loading="lazy"/>}
        <div className={styles.rankText}><div>{plan.href?<Link href={plan.href}>{plan.title}</Link>:<span>{plan.title}</span>}<small>{row.positive_votes} swipe{row.positive_votes===1?"":"s"}</small></div>
          <div className={styles.track} role="meter" aria-label={`${plan.title} popularity`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={row.positive_votes}><span style={{width:`${row.positive_votes/max*100}%`}}/></div>
        </div></li>})}</ol>
    </section>
  </main>;
}
