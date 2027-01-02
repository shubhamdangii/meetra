"use client";
// App-wide state: today's events, chosen city, saved plans, requested seats, toasts.
import { AnimatePresence, motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { startTransition, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CONFIG } from "@/lib/config";
import { buildEvents, type CustomPlan, type MeetEvent, startOfToday, cityEventCounts, isDiscoveryEvent } from "@/lib/events";
import { getSupabase } from "@/lib/supabase";
import { afterWindowLoad } from "@/lib/after-window-load";
import { absUrl, store } from "@/lib/store";
import { BROWSING_CITY_KEY, chooseBrowsingCity, resolveBrowsingCity, mayAutoLocate, matchesBrowsingCity } from "@/lib/browsing-city";
import { setCityCatalog, type City } from "@/lib/cities";
import { useAuth } from "./AuthProvider";
import { PlanReactionCard, type PlanReaction } from "./PlanReactionCard";
import tone from "./PopupTone.module.css";

const NEAR_KM = 80;
const negativeNotice = /couldn|could not|can[’']?t|unable|⚠|error|fail|cancel(?:led|ed|lation)|declined|denied|invalid|not saved|try again/i;

export type ConfirmOpts = { title: string; body?: string; ok?: string; cancel?: string; danger?: boolean; icon?: string; reason?: (v: string | null) => void };
type Req = { id: string; name: string; friend: boolean; at: number };
type Ctx = {
  ready: boolean;                       // false during the static pre-render; true in the browser
  cities: City[];
  cityResolved: boolean;
  reloadCities: () => Promise<City[]>;
  catalogError: boolean;
  customLoaded: boolean;                // real events (from the database) have arrived
  today: Date;
  all: MeetEvent[]; upcoming: MeetEvent[]; past: MeetEvent[];
  byId: (id: string) => MeetEvent | undefined;
  cityEventSummary: (citySlug: string) => string | null;
  /** Admin screens only: events of EVERY city, paused ones too (the public lists stay live-only). */
  adminAll: MeetEvent[]; adminById: (id: string) => MeetEvent | undefined;
  locateCity?: () => void;
  city: string; setCity: (c: string, options?: { stayOnPage?: boolean }) => void; inCity: (e: MeetEvent) => boolean;
  isSaved: (id: string) => boolean; toggleSave: (id: string, showEmptyCard?: boolean) => void; savedIds: string[];
  requests: Req[]; addRequest: (r: Req) => void;
  toast: (msg: string) => void;
  showPlanReaction: (reaction: PlanReaction) => void;
  /** Styled "Are you sure?" dialog. Resolves true when the person confirms. */
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  reloadCustom: () => void;
  /** Example plans a main admin removed from the site (Event library). */
  hiddenKeys: Set<string>; reloadHidden: () => void;
};
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("useApp outside AppProvider"); return c; };

async function fetchEventCatalogue(from: string) {
  const sb = getSupabase()!;
  const [plans, flags] = await Promise.all([
    sb.from("custom_plans").select("*").gte("starts_on", from),
    sb.rpc("event_catalog_verification"),
  ]);
  const byRef = new Map<string, { ready: boolean; completed: boolean }>(
    (Array.isArray(flags.data) && !flags.error ? flags.data : []).map(f => [f.plan_ref, f])
  );
  return { data: plans.data?.map(p => ({ ...p, verified: byRef.get(p.plan_ref)?.ready === true,
    completedVerified: byRef.get(p.plan_ref)?.completed === true })) as CustomPlan[] | undefined,
    error: plans.error || flags.error };
}

// Share only concurrent requests, never stale booking or verification data.
const catalogueInflight = new Map<string, ReturnType<typeof fetchEventCatalogue>>();
function loadEventCatalogue(from: string) {
  const pending=catalogueInflight.get(from);
  if(pending) return pending;
  const request=fetchEventCatalogue(from).finally(()=>{ if(catalogueInflight.get(from)===request) catalogueInflight.delete(from); });
  catalogueInflight.set(from,request);
  return request;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { ready: authReady, session, me } = useAuth();
  const path = usePathname();
  const loginPage = /^\/login\/?$/.test(path ?? "");
  const accountId = session?.user.id;
  const profileCity = me?.city_slug ?? "";
  const mayPromptForLocation = authReady && !!path && !/^\/(admin|host|login|ticket|profile)/.test(path)
    && (!accountId || (!!me && !profileCity));
  const [ready, setReady] = useState(false);
  const [cityError, setCityError] = useState(false);
  const [planError, setPlanError] = useState(false);
  const [plansLoaded, setCustomLoaded] = useState(false);
  const [cityResolved, setCityResolved] = useState(false);
  const customLoaded = plansLoaded && cityResolved;
  const [today, setToday] = useState(() => new Date(0));
  const [browserCity, setCityState] = useState(CONFIG.defaultCity);
  const [manualCity, setManualCity] = useState<string | null>(null);
  const manualCityRef = useRef<string | null>(null);
  const [cities, setCities] = useState<City[]>([]);
  const city = resolveBrowsingCity(cities, manualCity, profileCity, browserCity);
  const inCity = useCallback((event: MeetEvent) => matchesBrowsingCity(city, event.city), [city]);
  const selectCity = (slug: string, options?: { stayOnPage?: boolean }) => {
    chooseBrowsingCity(cities, slug, (chosen) => {
      manualCityRef.current = chosen;
      setManualCity(chosen);
      setCityState(chosen);
      store.set(BROWSING_CITY_KEY, chosen);
      store.set("mt-city", chosen);
      setSoon(false);
    }, () => {
      // Home and Explore already derive their event lists from this context.
      // Switching city there must not reload the document or restart hydration.
      const currentPath = path?.replace(/\/+$/, "") ?? "";
      if (!options?.stayOnPage && currentPath !== "" && currentPath !== "/events") window.location.assign(absUrl("/"));
    });
  };
  const [saved, setSaved] = useState<string[]>([]);
  const savedRef = useRef<string[]>([]);
  const [planReaction, setPlanReaction] = useState<PlanReaction | null>(null);
  const [requests, setRequests] = useState<Req[]>([]);
  const [custom, setCustom] = useState<CustomPlan[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastRed = toastMsg ? negativeNotice.test(toastMsg) : false;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ask, setAsk] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [reason,setReason]=useState("");
  const confirmFn = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => {setReason("");setAsk({ ...o, resolve });}), []);
  const answer = (v: boolean) => { if(v) ask?.reason?.(reason||null); ask?.resolve(v); setAsk(null); };
  useEffect(() => {
    if (!ask) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { ask.resolve(false); setAsk(null); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [ask]);

  const [soon, setSoon] = useState(false);
  const reloadCities = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) { setCities([]); setCityCatalog([]); return []; }
    let { data, error } = await sb.from("cities").select("slug,name,description,image_url,is_live,timezone,latitude,longitude,activated_at,is_new").order("name");
    if (error) {
      const fallback = await sb.from("cities").select("slug,name,is_live,timezone").order("name");
      data = fallback.data as typeof data; error = fallback.error;
    }
    setCityError(!!error);
    if (error) return [];
    const rows = ((data ?? []) as Partial<City>[]).map((c) => ({
      slug: c.slug ?? "", name: c.name ?? c.slug ?? "", description: c.description ?? "",
      image_url: c.image_url ?? null, is_live: !!c.is_live, timezone: c.timezone ?? "Asia/Kolkata",
      latitude: c.latitude ?? null, longitude: c.longitude ?? null,
      activated_at: c.activated_at ?? null, is_new: !!c.is_new,
    })).filter((c) => !!c.slug);
    setCities(prev=>JSON.stringify(prev)===JSON.stringify(rows)?prev:rows); setCityCatalog(rows); return rows;
  }, []);

  // Everything that depends on the date or the visitor's browser starts after mount.
  useEffect(() => {
    let alive = true;
    let clock: ReturnType<typeof setTimeout>;
    const refreshDay = () => {
      clearTimeout(clock);
      const day = startOfToday();
      setToday(prev => +prev === +day ? prev : day);
      clock = setTimeout(refreshDay, 86400000 - ((Date.now() + 19800000) % 86400000) + 50);
    };
    refreshDay();
    document.addEventListener("visibilitychange", refreshDay);
    savedRef.current = store.get<string[]>("mt-saved", []);
    setSaved(savedRef.current);
    try { localStorage.removeItem("mt-requests"); } catch { /* storage blocked */ }
    manualCityRef.current = store.get<string | null>(BROWSING_CITY_KEY, null);
    setManualCity(manualCityRef.current);
    startTransition(() => setReady(true));
    const selectedCity = (loadedCities: City[]) => {
      if (!alive) return;
      const chosen = store.get("mt-city", "");
      const first = loadedCities.find((x) => x.is_live)?.slug ?? "";
      const selected = loadedCities.some((x) => x.slug === chosen && x.is_live) ? chosen : first;
      setCityState(selected); if (selected) store.set("mt-city", selected);
    };
    reloadCities().then(selectedCity).catch(() => { if (alive) setCityError(true); }).finally(() => { if (alive) setCityResolved(true); });
    return () => { alive = false; clearTimeout(clock); document.removeEventListener("visibilitychange", refreshDay); };
  }, [reloadCities]);

  // The login page has no event catalogue consumer. Keep the network clear for authentication.
  // Start loading on the next route, without caching or guessing any booking/verification status.
  useEffect(() => {
    if (loginPage) return;
    let alive = true;
    const sb = getSupabase();
    const from = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
    if (!sb) { setPlanError(true); setCustomLoaded(true); }
    else loadEventCatalogue(from).then(({ data, error }) => {
      if (!alive) return;
      startTransition(() => {
        setPlanError(!!error);
        if (data) setCustom(data);
        setCustomLoaded(true);
      });
    }, () => { if (alive) { setPlanError(true); setCustomLoaded(true); } });
    return () => { alive = false; };
  }, [loginPage]);

  useEffect(() => {
    const sb = getSupabase(); if (!sb) return;
    const ch = sb.channel("active-cities").on("postgres_changes", { event: "*", schema: "public", table: "cities" }, () => { reloadCities(); }).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [reloadCities]);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), negativeNotice.test(msg) ? 5000 : 3000);
  }, []);

  const canLocate = ready && mayPromptForLocation && !!cities.length && mayAutoLocate(cities, manualCity);
  const locationRequest = useRef(0);
  const locate = useCallback((explicit: boolean) => {
    if (!canLocate || !("geolocation" in navigator)) return;
    const request = ++locationRequest.current;
    navigator.geolocation.getCurrentPosition((pos) => {
      if (request !== locationRequest.current || !mayAutoLocate(cities, manualCityRef.current)) return;
      store.set("mt-geo", "asked");
      const { latitude: la, longitude: lo } = pos.coords;
      const km = (a: number, b: number, c: number, d: number) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
      const near = cities.filter((c) => c.is_live && c.latitude != null && c.longitude != null).map((c) => [c.slug, km(la, lo, c.latitude!, c.longitude!)] as const).sort((x, y) => x[1] - y[1])[0];
      if (near && near[1] <= NEAR_KM) { setCityState(near[0]); store.set("mt-city", near[0]); }
      else setSoon(true);
    }, () => {
      if (explicit && request === locationRequest.current) toast("Location unavailable. Choose your city manually.");
    }, { maximumAge: 6e5, timeout: 15000 });
  }, [canLocate, cities, toast]);

  useEffect(() => {
    if (!canLocate) return;
    const request = locationRequest.current;
    if (!store.get("mt-geo", "") && navigator.permissions?.query) void navigator.permissions.query({ name: "geolocation" }).then(status => {
      if (status.state === "granted" && request === locationRequest.current) locate(false);
    }).catch(() => { /* The city picker still supports explicit requests. */ });
    return () => { locationRequest.current++; };
  }, [canLocate, locate]);
  useEffect(() => { if (profileCity) setSoon(false); }, [profileCity]);

  const [hiddenKeys, setHidden] = useState<Set<string>>(new Set());
  const reloadHidden = useCallback(() => {
    getSupabase()?.from("hidden_templates").select("key").then(({ data }) => setHidden(new Set(((data ?? []) as { key: string }[]).map((r) => r.key))));
  }, []);
  // Only sample catalogues and the two template-management desks consume hidden keys.
  // Guest visits should not issue a request for admin template visibility.
  const templateManagerPage = /^\/(?:admin|host)(?:\/|$)/.test(path ?? "");
  useEffect(() => { if (CONFIG.samplePlans || templateManagerPage) reloadHidden(); }, [reloadHidden, templateManagerPage]);

  // Admin "Refresh everyone's cache": when the site version in the database changes, this browser drops its saved
  // copies of the site (pages, code, photos) and reloads once. Logins and personal choices (city, saved plans) stay.
  useEffect(() => {
    const sb = getSupabase(); if (!sb) return;
    const KEY = "mt-cache-ver";
    let busy = false;
    const check = async () => {
      if (busy) return; busy = true;
      try {
        const { data } = await sb.rpc("site_cache_version");
        if (typeof data !== "string") return;
        const mine = localStorage.getItem(KEY);
        if (mine === null) { localStorage.setItem(KEY, data); return; }   // first visit: nothing old to clear
        if (mine === data) return;
        localStorage.setItem(KEY, data);
        try { if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k); } catch {}
        try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch {}
        window.location.reload();
      } catch {} finally { busy = false; }
    };
    const stopInitialCheck = afterWindowLoad(check);
    const onShow = () => { if (document.visibilityState === "visible") { stopInitialCheck(); void check(); } };
    document.addEventListener("visibilitychange", onShow);
    const t = setInterval(check, 5 * 60_000);
    return () => { stopInitialCheck(); document.removeEventListener("visibilitychange", onShow); clearInterval(t); };
  }, []);
  const data = useMemo(() => (ready ? buildEvents(today, custom, hiddenKeys, cities.filter((x) => x.is_live).map((x) => x.slug)) : { all: [], upcoming: [], past: [] }), [ready, today, custom, hiddenKeys, cities]);
  const discovery = useMemo(() => ({ upcoming: data.upcoming.filter(isDiscoveryEvent), past: data.past.filter(isDiscoveryEvent) }), [data]);
  const index = useMemo(() => new Map(data.all.map((e) => [e.id, e])), [data]);
  const byId=useCallback((id:string)=>index.get(id),[index]);
  const [eventClock, setEventClock] = useState(0);
  useEffect(() => {
    if (!ready) return;
    const refresh = () => setEventClock(Date.now());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [ready]);
  const cityCounts = useMemo(() => cityEventCounts(data.all, eventClock || Date.now()), [data, eventClock]);
  // events published, cancelled or moved by the team show up without a reload: every 2 minutes and when the tab is opened again
  useEffect(() => {
    if (!ready || loginPage) return;
    const sb = getSupabase(); if (!sb) return;
    let lastRefresh = 0;
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now()-lastRefresh<1500) return;
      lastRefresh=Date.now();
      const from = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
      loadEventCatalogue(from).then(({ data, error }) => { setPlanError(!!error); if (data) setCustom((prev) => (JSON.stringify(prev) === JSON.stringify(data) ? prev : (data as CustomPlan[]))); }, () => {});
    };
    const t = setInterval(refresh, 2 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", refresh); };
  }, [ready, loginPage]);
  // Only build the unfiltered catalogue when a consumer needs admin data.
  const adminCatalogue = useMemo(() => {
    let all: MeetEvent[] | undefined;
    let index: Map<string, MeetEvent> | undefined;
    function getAll() {
      all ??= ready ? buildEvents(today, custom, hiddenKeys, cities.map(x => x.slug)).all : [];
      return all;
    }
    return {
      getAll,
      byId(id: string) {
        index ??= new Map(getAll().map(e => [e.id, e]));
        return index.get(id);
      },
    };
  }, [ready, today, custom, hiddenKeys, cities]);

  const showPlanReaction = (reaction: PlanReaction) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastMsg(null);
    setPlanReaction(reaction);
  };
  const commitSaved = (next: string[]) => {
    savedRef.current = next;
    setSaved(next);
    store.set("mt-saved", next);
  };

  const value: Ctx = {
    ready, cities, cityResolved, reloadCities, catalogError: cityError || planError, customLoaded, today, ...data, ...discovery, hiddenKeys, reloadHidden,
    byId,
    cityEventSummary: slug => {
      if (!customLoaded || planError) return null;
      const { live, upcoming } = cityCounts[slug] ?? { live: 0, upcoming: 0 };
      return live && upcoming ? `${live} live · ${upcoming} upcoming`
        : live ? `${live} live` : upcoming ? `${upcoming} upcoming` : "No scheduled events yet";
    },
    get adminAll() { return adminCatalogue.getAll(); }, adminById: adminCatalogue.byId,
    city,
    setCity: selectCity,
    locateCity: canLocate && typeof navigator !== "undefined" && "geolocation" in navigator ? () => locate(true) : undefined,
    inCity,
    isSaved: (id) => saved.includes(id),
    savedIds: saved,
    toggleSave: (id, showEmptyCard) => {
      const previous = savedRef.current;
      const on = !previous.includes(id);
      const next = on ? [...previous, id] : previous.filter((x) => x !== id);
      commitSaved(next);
      if (!on && showEmptyCard) {
        showPlanReaction({ kind: "saved", undo: () => {
          if (!savedRef.current.includes(id)) commitSaved([...savedRef.current, id]);
        } });
      } else {
        toast(on ? "♥ Saved to your plans" : "Removed from saved");
      }
    },
    showPlanReaction,
    requests,
    addRequest: (r) => setRequests((l) => { const next = [r, ...l.filter((x) => x.id !== r.id)]; return next; }),
    toast,
    confirm: confirmFn,
    reloadCustom: () => { const from = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10); if (getSupabase()) void loadEventCatalogue(from).then(({ data, error }) => { setPlanError(!!error); if (data) setCustom(data); }); },
  };

  return (
    <AppCtx.Provider value={value}>
      {soon && mayPromptForLocation && (
        <div className="soon-wrap" role="dialog" aria-modal="true" aria-label="Coming soon">
          <div className={`soon-card ${tone.green} ${tone.surface}`}>
            <span className="soon-em" aria-hidden="true">📍</span>
            <h2>minglos is coming to your city soon</h2>
            <p>Right now we host meetups in:</p>
            <ul>{Object.entries(CONFIG.cities).filter(([, c]) => c.live).map(([k, c]) => (
              <li key={k}><button type="button" className="btn btn-white btn-sm" onClick={() => selectCity(k)}>📍 {c.name}</button></li>))}</ul>
            <p className="muted">Pick one to look around, or follow us on Instagram to hear first when we launch near you.</p>
            <a className="btn btn-sun btn-sm" href={CONFIG.instagram} target="_blank" rel="noopener noreferrer">Follow on Instagram</a>
          </div>
        </div>
      )}
      {children}
      {planReaction && <PlanReactionCard reaction={planReaction} onClose={() => setPlanReaction(null)} />}
      <AnimatePresence>
        {toastMsg && (
          <motion.div key={toastMsg} className={`toast show ${tone.toastCard} ${tone.surface} ${toastRed ? tone.red : tone.green}`}
            data-tone={toastRed ? "red" : "green"} role={toastRed ? "alert" : "status"}
            initial={{ y: 40, opacity: 0, x: "-50%" }} animate={{ y: 0, opacity: 1, x: "-50%" }} exit={{ y: 40, opacity: 0, x: "-50%" }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}>
            <span className={tone.label} aria-hidden="true">{toastRed?"!":"✓"}</span>
            <span>{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {ask?.reason && <CancelBooking ask={ask} reason={reason} change={setReason} answer={answer} />}
        {ask && !ask.reason && (
          <motion.div className="cfm-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => answer(false)}>
            <motion.div className={`cfm ${tone.surface} ${ask.danger ? tone.red : tone.green}`} role="alertdialog" aria-modal="true" aria-labelledby="cfm-t" onClick={(e) => e.stopPropagation()}
              initial={{ y: 60, scale: 0.9, rotate: -2, opacity: 0 }} animate={{ y: 0, scale: 1, rotate: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 24 }}>
              <motion.span className="cfm-ic" aria-hidden="true" initial={{ scale: 0.3, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 12, delay: 0.08 }}>{ask.icon ?? (ask.danger ? "⚠️" : "🤔")}</motion.span>
              <h3 id="cfm-t">{ask.title}</h3>
              {ask.body && <p style={{color:"var(--popup-muted)"}}>{ask.body}</p>}

              <div className="cfm-btns">
                <button type="button" className="btn btn-white" onClick={() => answer(false)} autoFocus>{ask.cancel ?? "Go back"}</button>
                <button type="button" className={`btn ${ask.danger ? "btn-danger" : "btn-ink"}`} onClick={() => answer(true)}>{ask.ok ?? "Yes"}</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppCtx.Provider>
  );
}

function CancelBooking({ask,reason,change,answer}:{ask:ConfirmOpts;reason:string;change:(value:string)=>void;answer:(ok:boolean)=>void}){
  const [final,setFinal]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const keep=useRef<HTMLButtonElement>(null);
  const armed=useRef(0);
  useEffect(()=>{
    const el=dialog.current;
    if(!el)return;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{keep.current?.focus({preventScroll:true});},[final]);
  return <dialog ref={dialog} aria-labelledby="cancel-heading" aria-describedby="cancel-consequence" onCancel={e=>{e.preventDefault();answer(false);}}
    style={{margin:"auto",width:"min(92vw,420px)",maxHeight:"85dvh",padding:"clamp(16px,5vw,24px)",background:"#fff",color:"#283a09",border:0,borderRadius:24,boxShadow:"0 18px 80px #18240544",textAlign:"left",overflowY:"auto",overscrollBehavior:"contain"}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
      <strong style={{fontSize:12,letterSpacing:1.2,color:"#a11848"}}>{final?"FINAL CHECK":"YOUR BOOKING"}</strong>
      <button className="btn btn-white btn-sm" type="button" aria-label="Close and keep booking" style={{minWidth:44,padding:0}} onClick={()=>answer(false)}>×</button>
    </div>
    <h3 style={{fontSize:"clamp(21px,5.8vw,26px)",lineHeight:1.14,margin:"12px 0"}} id="cancel-heading">{final?"Are you sure about this?":ask.title}</h3>
    <p id="cancel-consequence" style={{fontSize:15,lineHeight:1.5,margin:"0 0 16px",color:"#465135"}}>{ask.body}</p>
    {!final&&<label style={{display:"grid",gap:8,fontWeight:700,fontSize:14}}>Reason (optional)
      <select style={{width:"100%",minWidth:0,minHeight:48,fontSize:16,color:"#243508",WebkitTextFillColor:"#243508",backgroundColor:"#f6f8ef",border:"1px solid #abb49b",borderRadius:14,padding:"10px 12px",colorScheme:"light"}} value={reason} onChange={e=>change(e.target.value)}><option value="">Prefer not to say</option><option value="schedule">Schedule changed</option><option value="personal">Personal reasons</option><option value="transport">Travel or transport</option><option value="changed_mind">Changed my mind</option><option value="other">Other</option></select></label>}
    <div style={{display:"grid",gap:10,marginTop:18}}>
      <button ref={keep} className="btn btn-sun" type="button" onClick={()=>answer(false)}>Keep my spot</button>
      <button type="button" className="btn btn-white" style={{color:"#a11848",borderColor:"#ebbecb"}} onClick={()=>{
        if(!final){armed.current=Date.now()+450;setFinal(true);}
        else if(Date.now()>=armed.current)answer(true);
      }}>{final?"Confirm cancellation":"Yes, cancel"}</button>
    </div>
  </dialog>;
}
