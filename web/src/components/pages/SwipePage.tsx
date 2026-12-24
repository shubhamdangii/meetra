"use client";
import { responsiveImage } from "@/lib/responsive-images";
import { gaEvent } from "@/lib/ga4";
import { AnimatePresence, motion, useDragControls, useMotionValue, useReducedMotion, useTransform, type PanInfo } from "framer-motion";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { cityName } from "@/lib/events";
import { discoverPlans } from "@/lib/discover-catalog";
import { store } from "@/lib/store";
import { useTribes } from "../CommunityDiscovery";
import { tribeScore, isSoloEvent } from "@/lib/tribes";
import { DEMAND_TARGET } from "@/lib/tribes";
import styles from "./SwipePage.module.css";

const actionIcons = {
  undo: "M4 10a8 8 0 1 1 1 6M4 5v5h5",
  pass: "m6 6 12 12M18 6 6 18",
  save: "M20.8 8.6c0 4.5-8.8 9.6-8.8 9.6S3.2 13.1 3.2 8.6a4.5 4.5 0 0 1 8.8-1.4 4.5 4.5 0 0 1 8.8 1.4Z",
};

function ActionIcon({ name }: { name: keyof typeof actionIcons }) {
  return <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={actionIcons[name]} /></svg></span>;
}

type Direction = "right" | "left";
type Plan = { category?:string; id: string; title: string; image: string | null; description: string; steps: string[]; price: string; place: string; city: string; time: string; tags: string[]; href?: string; freeBooking?: boolean; type: string };
type Choice = { addedSave?: boolean; direction: Direction; source: "gesture" | "button" };
type Count = { plan_ref: string; positive_votes: number };
const memoryIds = new Map<string, string>();
const memoryOwners = new Map<string, string>();
function sessionId(scope: string) {
  const key = `minglos-discover-device-${scope}`;
  let id = store.get<string>(key, "") || memoryIds.get(key);
  const guestKey = "minglos-discover-device-visitor";
  const guest = store.get<string>(guestKey, "") || memoryIds.get(guestKey) || "";
  if (!id && scope !== "visitor" && guest && !(store.get<string>(`minglos-device-owner-${guest}`, "") || memoryOwners.get(guest))) id = guest;
  if (scope === "visitor" && id && (store.get<string>(`minglos-device-owner-${id}`, "") || memoryOwners.get(id))) id = undefined;
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) id = crypto.randomUUID();
  if (scope !== "visitor") { store.set(`minglos-device-owner-${id}`, scope); memoryOwners.set(id,scope); }
  memoryIds.set(key, id); store.set(key, id); return id;
}

function validChoices(value: unknown): Record<string, Choice> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, choice]) => id !== "__proto__" && id !== "constructor" && id !== "prototype" && choice && typeof choice === "object" && ["left","right"].includes(choice.direction) && ["button","gesture"].includes(choice.source)));
}

function Card({ plan, busy, votes, onSwipe, create }: { plan: Plan; busy: boolean; votes: number; onSwipe: (d: Direction) => void; create: () => void }) {
  const [flipped, setFlipped] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [originalImage, setOriginalImage] = useState(false);
  const pictureSources = plan.image ? responsiveImage(plan.image, "(max-width: 600px) 90vw, 460px") : {};
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-180, 180], [-9, 9]);
  const yes = useTransform(x, [25, 100], [0, 1]);
  const no = useTransform(x, [-100, -25], [1, 0]);
  const controls = useDragControls();
  const reduced = useReducedMotion();
  const flip = () => { x.set(0); setFlipped(v => !v); };
  function dragEnd(_: unknown, info: PanInfo) {
    if (busy) return;
    const distance = Math.abs(info.offset.x);
    if (distance <= Math.abs(info.offset.y)) return;
    const isFlick = distance >= 24 && Math.abs(info.velocity.x) > 600 && Math.sign(info.velocity.x) === Math.sign(info.offset.x);
    if (distance >= 64 || isFlick) onSwipe(info.offset.x > 0 ? "right" : "left");
  }
  return <motion.article className={styles.card} style={{ x, rotate }} drag={busy ? false : "x"} dragControls={controls} dragListener={false}
    dragConstraints={{ left: 0, right: 0 }} dragElastic={0.8} dragSnapToOrigin onDragEnd={dragEnd}
    onDragStartCapture={e => e.preventDefault()} onPointerDown={e => {
      if (!busy && e.isPrimary && e.button === 0 && e.target instanceof Element && !e.target.closest("button,a,[data-scroll]")) controls.start(e);
    }} tabIndex={busy ? -1 : 0} aria-keyshortcuts="ArrowLeft ArrowRight"
    onKeyDown={event => {
      if (busy || event.target !== event.currentTarget || event.repeat || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      onSwipe(event.key === "ArrowRight" ? "right" : "left");
    }} aria-label={`${plan.title} plan card. Use left arrow to pass or right arrow to vote.`}>
    <motion.div className={styles.flipper} animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: reduced ? 0 : .45, ease: [0.22, 1, 0.36, 1] }}>
      <div className={styles.face} aria-hidden={flipped} inert={flipped}>
        <div className={styles.photo}>
          {plan.image && !imageFailed ? <img key={originalImage ? "original" : "responsive"} src={plan.image} {...(originalImage ? {} : pictureSources)} decoding="async" fetchPriority="high" onError={() => { if (!originalImage && "srcSet" in pictureSources) setOriginalImage(true); else setImageFailed(true); }} alt={plan.title} draggable={false} /> : <span className={styles.photoArt} aria-hidden="true">✦</span>}
          <span className={styles.photoShade} aria-hidden="true" />
          <div className={styles.photoChips}><span className={plan.freeBooking ? "free-swipe-badge" : undefined}>{plan.freeBooking ? "FREE BOOKING" : plan.href ? "Upcoming plan" : "Meetup idea"}</span><span className={styles.photoCity}>📍 {plan.city}</span></div>
          <span className={styles.interest}>♥ {votes} interested</span>
        </div>
        <div className={styles.body}>
          <div className={styles.meta}><span>{plan.href ? plan.time : "Date TBD"}</span><span className={styles.metaCity}>{plan.city}</span></div>
          <h2>{plan.title}</h2>
          <p className={styles.summary}>{plan.description}</p>
          <p className={styles.where}><span>{plan.place}</span><span className={plan.freeBooking ? "free-swipe-price" : undefined}>{plan.price}</span></p>
          <div className={styles.cardButtons}><button onClick={flip} disabled={busy}>The Plan <span aria-hidden="true">↻</span></button><Link href="/host/?new=1" aria-disabled={busy} onClick={e => { if (busy) { e.preventDefault(); return; } create(); }}>Create This <span aria-hidden="true">＋</span></Link></div>
        </div>
      </div>
      <div className={`${styles.face} ${styles.back}`} aria-hidden={!flipped} inert={!flipped}>
        <div className={styles.backHeader}><span className={styles.eyebrow}>The plan</span><button onClick={flip} disabled={busy}>← Back</button></div>
        <div className={styles.details} data-scroll><h2>{plan.title}</h2><p>{plan.description}</p><h3>How it unfolds</h3>
          {plan.steps.length ? <ol>{plan.steps.map((step, i) => <li key={i}>{step}</li>)}</ol> : <p>The host will confirm the schedule when this idea becomes a dated plan.</p>}
          <dl><dt>{plan.freeBooking ? "Booking fee" : "Per person"}</dt><dd>{plan.price}</dd><dt>Location</dt><dd>{plan.place}</dd><dt>When</dt><dd>{plan.time}</dd><dt>Interested</dt><dd>{votes} {votes === 1 ? "person" : "people"}</dd></dl>
          <div className={styles.tags}>{plan.tags.map(t => <span key={t}>{t}</span>)}</div>
          {plan.href && <Link className={styles.eventLink} href={plan.href}>View event & booking details ↗</Link>}
        </div><p className={styles.dragHint}>Swipe left to pass · right to vote</p>
      </div>
    </motion.div>
    <motion.span className={`${styles.stamp} ${styles.yes}`} style={{ opacity: yes }}>WANT IN</motion.span>
    <motion.span className={`${styles.stamp} ${styles.no}`} style={{ opacity: no }}>PASS</motion.span>
  </motion.article>;
}

// "Need a spark?": tap one to fill the form, then change anything
const SPARKS: { title: string; description: string; when: string }[] = [
  { title: "Sunrise trek and chai", description: "Meet before sunrise, take an easy trail and share chai and breakfast at the top.", when: "weekend" },
  { title: "Pottery and playlists", description: "A small clay session with good music. Everyone takes home what they make.", when: "weekday_evening" },
  { title: "Street food walk", description: "Five local stops with a host who knows them, splitting the bill as we go.", when: "weekend" },
  { title: "Open mic at a café", description: "Poems, songs or stories, five minutes each. Listeners are welcome too.", when: "weekday_evening" },
  { title: "Midnight Maggi and card games", description: "Late night snacks, easy card games and new friends.", when: "late_night" },
  { title: "Book swap picnic", description: "Bring a book you loved, leave with a new one and talk about both in the park.", when: "weekend" },
];
const WHEN: [string, string][] = [["weekday_evening", "Weekday evening"], ["weekend", "Weekend"], ["late_night", "Late night"]];

function AddIdea({ city, scope, back }: { city: string; scope: string; back: () => void }) {
  const auth = useAuth(); const { toast } = useApp();
  const [title, setTitle] = useState(""); const [desc, setDesc] = useState("");
  useEffect(() => { const params = new URLSearchParams(window.location.search); if (params.get("tab") === "idea") setTitle((params.get("title") ?? "").slice(0,80)); }, []); const [when, setWhen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [sent, setSent] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null); const sending = useRef(false);
  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (sending.current) return;
    const t = title.trim().replace(/\s+/g, " ");
    if (t.length < 3) { setErr("Give your plan a title (3 to 80 characters)."); titleRef.current?.focus(); return; }
    if (!city || city === "all") { setErr("Choose a city at the top first."); return; }
    if (!auth.client) { setErr("Ideas can't be sent right now. Please try again in a moment."); return; }
    sending.current = true; setBusy(true); setErr("");
    try {
      const { error } = await auth.client.rpc("submit_plan_idea", { p_city: city, p_title: t, p_description: desc.trim() || null, p_best_time: when, p_device: sessionId(scope) });
      if (error) { setErr(error.code === "23514" ? error.message : /fetch|network/i.test(error.message) ? "No connection. Check your internet and try again." : "Couldn't send your idea. Please try again in a moment."); return; }
      setSent(t); setTitle(""); setDesc(""); setWhen(null); toast("💡 Idea sent. Thank you!");
    } catch { setErr("No connection. Check your internet and try again."); }
    finally { sending.current = false; setBusy(false); }
  }
  if (sent) return <div className={styles.ideaDone} role="status">
    <span aria-hidden="true">💡</span><h2>Idea sent for {cityName(city)}</h2>
    <p>&ldquo;{sent}&rdquo; is with the Minglos team. We read every idea, and the popular ones become real plans you can book.</p>
    <div className={styles.ideaDoneButtons}><button type="button" onClick={() => setSent(null)}>Add another idea</button><button type="button" className={styles.primary} onClick={back}>Back to swiping</button></div>
  </div>;
  return <form className={styles.idea} onSubmit={submit} noValidate>
    <h2>Got a plan in mind?</h2>
    <p className={styles.ideaIntro}>Tell us what you&apos;d love to do in {cityName(city) || "your city"}. The team reviews every idea.</p>
    <label htmlFor="idea-title">Plan title <span>Required</span></label>
    <input ref={titleRef} id="idea-title" value={title} maxLength={80} placeholder="e.g. Sunday cycling and breakfast" autoComplete="off"
      aria-invalid={err.includes("title") || undefined} aria-describedby={err ? "idea-err" : undefined} onChange={e => { setTitle(e.target.value); setErr(""); }} />
    <label htmlFor="idea-desc">What happens? <span>Optional</span></label>
    <textarea id="idea-desc" value={desc} maxLength={500} rows={3} placeholder="A few lines on how the plan goes" onChange={e => { setDesc(e.target.value); setErr(""); }} />
    <small className={styles.chars}>{desc.length}/500</small>
    <fieldset className={styles.when}><legend>When would it work? <span>Optional</span></legend>
      {WHEN.map(([v, l]) => <button key={v} type="button" aria-pressed={when === v} className={when === v ? styles.on : undefined} onClick={() => setWhen(w => w === v ? null : v)}>{l}</button>)}
    </fieldset>
    <div className={styles.spark}><h3>Need a spark?</h3><p>Tap one, then make it yours.</p>
      <div className={styles.sparkList}>{SPARKS.map(s => <button key={s.title} type="button" onClick={() => { setTitle(s.title); setDesc(s.description); setWhen(s.when); setErr(""); titleRef.current?.focus(); }}>{s.title}</button>)}</div>
    </div>
    {err && <p id="idea-err" className={styles.ideaErr} role="alert">{err}</p>}
    <button type="submit" className={styles.ideaSubmit} disabled={busy}>{busy ? "Sending…" : "Send my idea"}</button>
    <p className={styles.ideaFine}>Ideas are never published on their own. You can send up to 5 a day.</p>
  </form>;
}

export default function SwipePage() {
  const auth = useAuth(); const { city } = useApp();
  return <SwipeSession key={`${auth.session?.user.id ?? "visitor"}:${city}`} />;
}

function SwipeSession() {
  const { ready, city, isSaved, toggleSave, toast, customLoaded, catalogError } = useApp();
  const auth = useAuth();
  const scope = auth.session?.user.id ?? "visitor";
  const prefs=useTribes();
  const key = `minglos-discover-choices-v2-${scope}`;
  const [tab, setTab] = useState<"swipe" | "idea">("swipe");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "idea") setTab("idea"); }, []);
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
  const alive = useRef(true);
  const requests = useRef(new Set<AbortController>());
  useEffect(() => { alive.current = true; return () => { alive.current = false; requests.current.forEach(c => c.abort()); }; }, []);
  const reduced = useReducedMotion();
  const changed = useRef(new Set<string>());
  useEffect(() => {
    let active = true;
    changed.current.clear(); setHistory([]); setLoaded(false);
    const previousDevice = store.get<string>("minglos-discover-device-visitor", "");
    const device = sessionId(scope);
    if (scope === "visitor" && previousDevice && previousDevice !== device) store.set(key, {});
    const local = validChoices(store.get<unknown>(key, {})); setChoices(local);
    if (!auth.client) { setLoaded(true); setMessage("Live voting is unavailable. You can still browse plans."); return; }
    auth.client.rpc("my_discover_swipes", { p_device: device }).then(({ data, error }) => {
      if (!active) return;
      if (error) { setMessage("Saved votes could not be loaded. Retrying a swipe will still count only once."); setLoaded(true); return; }
      setChoices(previous => {
        const next = { ...previous };
        for (const row of Array.isArray(data) ? data : []) if (typeof row.plan_ref === "string" && !["__proto__","constructor","prototype"].includes(row.plan_ref) && ["left","right"].includes(row.direction) && !changed.current.has(row.plan_ref)) next[row.plan_ref] = { direction: row.direction, source: "gesture" };
        store.set(key, next); return next;
      }); setLoaded(true);
    }, () => { if (active) { setLoaded(true); setMessage("Could not load previous votes. Please check your connection."); } });
    return () => { active = false; };
  }, [key, scope, auth.client]);
  useEffect(() => { setHistory([]); setMessage(""); }, [city]);

  const plans = useMemo<Plan[]>(() => discoverPlans(city), [city]);
  const refsKey = plans.map(p => p.id).join("|");
  const refs = useMemo(() => (refsKey ? refsKey.split("|") : []), [refsKey]);
  useEffect(() => {
    let active = true, fetching = false;
    setCounts(previous => previous.filter(row => refs.includes(row.plan_ref))); setRankError(false);
    async function refresh() {
      if (!refs.length) { if (active) { setCounts([]); setRankReady(true); } return; }
      if (!auth.client) { if (active) { setRankError(true); setRankReady(true); } return; }
      if (fetching || document.visibilityState !== "visible") return;
      fetching = true;
      try {
        const rows: Count[] = [];
        for (let i=0;i<refs.length;i+=300) {
          const { data,error } = await auth.client.rpc("discover_swipe_counts",{p_refs:refs.slice(i,i+300)});
          if (error) throw error;
          rows.push(...(Array.isArray(data) ? data : []).map((r: Count) => ({...r, positive_votes:Number(r.positive_votes)})).filter((r: Count) => refs.includes(r.plan_ref) && Number.isSafeInteger(r.positive_votes) && r.positive_votes >= 0));
        }
        if (active) { setCounts([...new Map(rows.map(row => [row.plan_ref,row])).values()]); setRankError(false); setRankReady(true); }
      } catch { if (active) setRankError(true); }
      finally { fetching = false; }
    }
    void refresh(); const timer=setInterval(refresh,10000);
    document.addEventListener("visibilitychange",refresh);
    return () => { active=false; clearInterval(timer); document.removeEventListener("visibilitychange",refresh); };
  }, [refs,revision,auth.client]);
  const remaining = useMemo(() => plans.filter(p => !choices[p.id]).sort((a,b)=>tribeScore(b.category??"",isSoloEvent(b),prefs.items)-tribeScore(a.category??"",isSoloEvent(a),prefs.items)), [plans, choices, prefs.items]);
  const top = remaining[0];
  const topId = useRef(top?.id); topId.current=top?.id;
  function remember(id: string, choice?: Choice) {
    changed.current.add(id);
    setChoices(previous => { const next={...previous}; if(choice) next[id]=choice; else delete next[id]; store.set(key,next); return next; });
  }
  async function decide(id: string, d: Direction, source: Choice["source"]) {
    if (lock.current || topId.current !== id || !loaded) return;
    lock.current=true; const controller = new AbortController(); requests.current.add(controller); setBusy(true); setMessage(source==="gesture" ? "Saving your swipe…" : "");
    try {
      const addedSave = source === "button" && d === "right" && !!top?.href && !isSaved(id);
      if (source==="gesture") {
        if (!auth.client) throw new Error();
        const {error}=await auth.client.rpc("record_discover_swipe",{p_device:sessionId(scope),p_plan_ref:id,p_direction:d}).abortSignal(controller.signal);
        if(error) throw error;
        if (!alive.current) return;
        setRevision(v=>v+1);
      } else if(addedSave) toggleSave(id);
      gaEvent(d==="left"?"discover_pass":source==="gesture"?"discover_vote":"discover_save",city);
      setDirection(d); remember(id,{direction:d,source,addedSave}); setHistory(h=>[...h,id]);
      if (source === "gesture") {
        setMessage(d === "right" ? "Right swipe saved. Your vote is counted." : "Passed. No positive vote added.");
      } else {
        setMessage(d === "right" ? "Interest saved." : "Passed.");
      }
    } catch { if (!alive.current) return; setMessage("Couldn’t save your swipe. Your card is still here. Please try again."); toast("Couldn’t save your swipe. Please try again."); }
    finally { requests.current.delete(controller); lock.current=false; if (alive.current) setBusy(false); }
  }
  async function undo() {
    const id=history.at(-1); if(!id || lock.current) return;
    lock.current=true; const controller = new AbortController(); requests.current.add(controller); setBusy(true);
    try {
      if(choices[id]?.source==="gesture") {
        if(!auth.client) throw new Error();
        const {error}=await auth.client.rpc("record_discover_swipe",{p_device:sessionId(scope),p_plan_ref:id,p_direction:null}).abortSignal(controller.signal);
        if(error) throw error; if (!alive.current) return; setRevision(v=>v+1);
      }
      if (choices[id]?.addedSave && isSaved(id)) toggleSave(id);
      gaEvent("discover_undo",city);
      remember(id); setHistory(h=>h.slice(0,-1)); setMessage("Last choice undone.");
    } catch { if (!alive.current) return; setMessage("Couldn’t undo. Please try again."); }
    finally { requests.current.delete(controller); lock.current=false; if (alive.current) setBusy(false); }
  }
  const hasRankingCity = !!city && city !== "all";
  const ranked=[...counts].filter(r=>r.positive_votes>0 && plans.some(p=>p.id===r.plan_ref)).sort((a,b)=>b.positive_votes-a.positive_votes || a.plan_ref.localeCompare(b.plan_ref)).slice(0,5);
  const max=ranked[0]?.positive_votes || 1;
  const showCards = ready && loaded && !!top;
  const stageRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tab !== "swipe" || catalogError) return;
    const stage = stageRef.current, actions = actionsRef.current;
    if (!stage || !actions) return;
    const nav = document.querySelector<HTMLElement>(".tabbar");
    const header = document.querySelector<HTMLElement>(".site-header");
    let frame = 0;
    const measure = () => {
      if (!stage.offsetWidth) return;
      const mobile = window.matchMedia("(max-width: 820px)").matches;
      const viewport = Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
      // Reserve the bottom bar even when its scroll animation temporarily hides it.
      const navSpace = nav && getComputedStyle(nav).display !== "none"
        ? nav.offsetHeight + (parseFloat(getComputedStyle(nav).bottom) || 0) : 0;
      const top = stage.getBoundingClientRect().top + window.scrollY;
      const gaps = (parseFloat(getComputedStyle(stage).marginBottom) || 0)
        + (parseFloat(getComputedStyle(actions).marginTop) || 0) + 12;
      const height = Math.floor(Math.max(mobile ? 210 : viewport <= 740 ? 340 : 390, Math.min(mobile ? 480 : 540,
        viewport - navSpace - top - actions.offsetHeight - gaps - 24)));
      const value = `${height}px`;
      if (stage.style.getPropertyValue("--discover-stage-height") !== value)
        stage.style.setProperty("--discover-stage-height", value);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    for (const el of [stage.parentElement, actions, nav, header]) if (el) observer?.observe(el);
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame); observer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, [tab, catalogError]);
  if (catalogError) return <section role="alert" className="wrap page-hero"><h1>Discover couldn’t load</h1><button className="btn btn-sun" onClick={() => location.reload()}>Retry</button></section>;
  return <div data-compact-footer data-page-pending={!loaded || !rankReady || !customLoaded ? "true" : undefined} className={`${styles.page} ${tab === "swipe" ? styles.swipePage : ""}`}>
    <div className={styles.heading}><div><div className={styles.eyebrow}><span>{cityName(city).replace("/", " / ")}</span>{city && <span>{plans.length} ideas</span>}</div><h1>Discover <em>meetups.</em></h1></div>{tab === "swipe" && <span className={styles.counter}>{plans.length-remaining.length}/{plans.length}</span>}</div>
    <div className={styles.tabs} role="tablist" aria-label="Discover" onKeyDown={e => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; const next = tab === "swipe" ? "idea" : "swipe"; setTab(next); document.getElementById(`tab-${next}`)?.focus(); }}>
      <button role="tab" id="tab-swipe" aria-selected={tab === "swipe"} tabIndex={tab === "swipe" ? 0 : -1} aria-controls="panel-swipe" className={tab === "swipe" ? styles.tabOn : undefined} onClick={() => setTab("swipe")}><span aria-hidden="true">🔥</span> Swipe</button>
      <button role="tab" id="tab-idea" aria-selected={tab === "idea"} tabIndex={tab === "idea" ? 0 : -1} aria-controls="panel-idea" className={tab === "idea" ? styles.tabOn : undefined} onClick={() => setTab("idea")}><span aria-hidden="true">💡</span> Add Idea</button>
    </div>
    <div id="panel-idea" role="tabpanel" aria-labelledby="tab-idea" hidden={tab !== "idea"}><AddIdea city={city} scope={scope} back={() => setTab("swipe")} /></div>
    <div className={tab === "swipe" ? styles.swipeLayout : undefined}>
    <div id="panel-swipe" role="tabpanel" aria-labelledby="tab-swipe" hidden={tab !== "swipe"}>
    <div ref={stageRef} className={`${styles.stage}${showCards ? ` ${styles.hasCards}` : ""}`} aria-busy={busy}>
      {showCards && <div className={styles.deckAccents} aria-hidden="true"><span /><span /></div>}
      {showCards && [remaining[2], remaining[1]].map((p, i) => p && <div key={p.id} className={`${styles.ghost} ${i === 0 ? styles.ghostBack : styles.ghostMid}`} aria-hidden="true" />)}
      <AnimatePresence mode="wait" custom={direction} initial={false}>
        {showCards ? <motion.div key={top.id} className={styles.cardSlot} custom={direction}
          initial={{opacity:0,y:reduced?0:14,scale:.96}} animate={{opacity:1,y:0,scale:1,x:0,rotate:0}}
          variants={{exit:(d:Direction)=>({opacity:0,x:reduced?0:d==="right"?420:-420,rotate:reduced?0:d==="right"?14:-14,transition:{duration:reduced?0:.28,ease:[0.4,0,1,1]}})}} exit="exit" transition={{duration:reduced?0:.28,ease:[0.22,1,0.36,1]}}>
          <Card plan={top} busy={busy} votes={counts.find(r=>r.plan_ref===top.id)?.positive_votes??0} onSwipe={d=>void decide(top.id,d,"gesture")}
            create={()=>{try{sessionStorage.setItem("minglos-discover-create",top.type)}catch{}}}/>
        </motion.div> : <div key="empty" className={styles.empty}>{!ready||!loaded||!customLoaded ? <div role="status" aria-label="Loading plans" className="skeleton swipe-loading" /> : <><span>✦</span><h2>{plans.length ? "You’re all caught up." : "No cards here yet."}</h2><p>{history.length ? "Undo your last choice or suggest something new." : "Suggest a meetup you’d like to join or browse upcoming plans."}</p><div className={styles.emptyButtons}><button type="button" onClick={() => setTab("idea")}>💡 Add an idea</button><Link href="/events/">Explore plans ↗</Link></div></>}</div>}
      </AnimatePresence>
    </div>
    <div ref={actionsRef} className={styles.actions}>
      <button type="button" disabled={busy||!history.length} onClick={()=>void undo()} aria-label="Undo last choice">
        <ActionIcon name="undo" />Undo
      </button>
      <button type="button" disabled={busy||!top||!loaded} onClick={()=>top&&void decide(top.id,"left","button")} aria-label="Pass this plan" className={styles.pass}>
        <ActionIcon name="pass" />Pass
      </button>
      <button type="button" disabled={busy||!top||!loaded} onClick={()=>top&&void decide(top.id,"right","button")} aria-label="Save interest and next" className={styles.save}>
        <ActionIcon name="save" />Save &amp; next
      </button>
    </div>
    <p role="status" className={styles.status}>{message || <>Voting shows interest only. <Link href="/events/">Book in Explore ↗</Link></>}</p>
    </div>
    <section className={styles.ranking} aria-labelledby="most-wanted">
      <div className={styles.rankHeading}><div><span className={styles.eyebrow}>{hasRankingCity ? cityName(city) : "City rankings"}</span><h2 id="most-wanted">Most Wanted</h2></div>{hasRankingCity && <span className={styles.live}>● Live Top 5</span>}</div>
      <p className={styles.rankNote}>{hasRankingCity ? "Ranked by unique right swipes in the last 30 days. Updates automatically." : "Choose a city to see its most wanted meetups."}</p>
      {rankError && <p role="alert">Counts are temporarily unavailable. <button onClick={()=>setRevision(v=>v+1)}>Retry</button></p>}
      {!rankError&&!rankReady&&<p>Loading the live ranking…</p>}
      {hasRankingCity&&rankReady&&!rankError&&!ranked.length&&<p className={styles.noVotes}>No right swipes in the last 30 days. Your next vote could start the list.</p>}
      <ol className={styles.rankList}>{ranked.map((row,index)=>{const plan=plans.find(p=>p.id===row.plan_ref);if(!plan)return null;return <li key={row.plan_ref} className={index===0?styles.winner:undefined}>
        <span className={styles.number}>{String(index+1).padStart(2,"0")}</span>{plan.image&&<img src={plan.image} {...responsiveImage(plan.image, "45px")} decoding="async" alt="" loading="lazy"/>}
        <div className={styles.rankText}><div>{plan.href?<Link href={plan.href}>{plan.title}</Link>:<span>{plan.title}</span>}<small>{plan.time} · {row.positive_votes} swipe{row.positive_votes===1?"":"s"}</small>{!plan.href && <small>{row.positive_votes>=DEMAND_TARGET?"Planning target reached · team review":`${row.positive_votes}/${DEMAND_TARGET} planning target`}</small>}</div>
          <div className={styles.track} role="meter" aria-label={`${plan.title} popularity`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={row.positive_votes}><span style={{width:`${row.positive_votes/max*100}%`}}/></div>
        </div></li>})}</ol>
    </section>
    </div>
  </div>;
}
