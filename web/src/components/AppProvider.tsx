"use client";
// App-wide state: today's events, chosen city, saved plans, requested seats, toasts.
import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CONFIG } from "@/lib/config";
import { buildEvents, type CustomPlan, type MeetEvent, startOfToday } from "@/lib/events";
import { getSupabase } from "@/lib/supabase";
import { store } from "@/lib/store";

/** City centres for "near me" on the first visit (add a line when a new city goes live). */
const CITY_AT: Record<string, [number, number]> = { ahmedabad: [23.0225, 72.5714], jaipur: [26.9124, 75.7873] };
const NEAR_KM = 80;

export type ConfirmOpts = { title: string; body?: string; ok?: string; cancel?: string; danger?: boolean; icon?: string };
type Req = { id: string; name: string; friend: boolean; at: number };
type Ctx = {
  ready: boolean;                       // false during the static pre-render; true in the browser
  customLoaded: boolean;                // real events (from the database) have arrived
  today: Date;
  all: MeetEvent[]; upcoming: MeetEvent[]; past: MeetEvent[];
  byId: (id: string) => MeetEvent | undefined;
  city: string; setCity: (c: string) => void; inCity: (e: MeetEvent) => boolean;
  isSaved: (id: string) => boolean; toggleSave: (id: string) => void; savedIds: string[];
  requests: Req[]; addRequest: (r: Req) => void;
  toast: (msg: string) => void;
  /** Styled "Are you sure?" dialog. Resolves true when the person confirms. */
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  reloadCustom: () => void;
  /** Example plans a main admin removed from the site (Event library). */
  hiddenKeys: Set<string>; reloadHidden: () => void;
};
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("useApp outside AppProvider"); return c; };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [customLoaded, setCustomLoaded] = useState(false);
  const [today, setToday] = useState(() => new Date(0));
  const [city, setCityState] = useState(CONFIG.defaultCity);
  const [saved, setSaved] = useState<string[]>([]);
  const [requests, setRequests] = useState<Req[]>([]);
  const [custom, setCustom] = useState<CustomPlan[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ask, setAsk] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirmFn = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setAsk({ ...o, resolve })), []);
  const answer = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  useEffect(() => {
    if (!ask) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { ask.resolve(false); setAsk(null); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [ask]);

  // Once per browser: ask for the visitor's location (never stored or sent anywhere) and pick the nearest city we
// run in. Further than NEAR_KM from all of them: show "Coming soon" with the cities we are in.
  const [soon, setSoon] = useState(false);
  useEffect(() => {
    // asked once per browser, also for people who picked a city before this existed
    if (store.get("mt-geo", "") || !("geolocation" in navigator)) return;
    if (/^\/(admin|host|login|ticket)/.test(window.location.pathname.replace(process.env.NEXT_PUBLIC_BASE_PATH ?? "", ""))) return;
    store.set("mt-geo", "asked");
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude: la, longitude: lo } = pos.coords;
      const km = (a: number, b: number, c: number, d: number) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
      const near = Object.entries(CITY_AT).filter(([c]) => CONFIG.cities[c]?.live).map(([c, [a, b]]) => [c, km(la, lo, a, b)] as const).sort((x, y) => x[1] - y[1])[0];
      if (near && near[1] <= NEAR_KM) { setCityState(near[0]); store.set("mt-city", near[0]); }
      else setSoon(true);
    }, () => {}, { maximumAge: 6e5, timeout: 15000 });
  }, []);

  // Everything that depends on the date or the visitor's browser starts after mount.
  useEffect(() => {
    setToday(startOfToday());
    const c = store.get("mt-city", CONFIG.defaultCity);
    setCityState(CONFIG.cities[c]?.live ? c : CONFIG.defaultCity);   // "all" is no longer offered
    setSaved(store.get<string[]>("mt-saved", []));
    setRequests(store.get<Req[]>("mt-requests", []));
    setReady(true);
    // Plans the team added from the admin page (launches, specials).
    const sb = getSupabase();
    const from = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
    if (!sb) setCustomLoaded(true);
    sb?.from("custom_plans").select("*").gte("starts_on", from).then(({ data }) => { if (data?.length) setCustom(data as CustomPlan[]); setCustomLoaded(true); }, () => setCustomLoaded(true));
  }, []);

  const [hiddenKeys, setHidden] = useState<Set<string>>(new Set());
  const reloadHidden = useCallback(() => {
    getSupabase()?.from("hidden_templates").select("key").then(({ data }) => setHidden(new Set(((data ?? []) as { key: string }[]).map((r) => r.key))));
  }, []);
  useEffect(() => { reloadHidden(); }, [reloadHidden]);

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
    check();
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onShow);
    const t = setInterval(check, 5 * 60_000);
    return () => { document.removeEventListener("visibilitychange", onShow); clearInterval(t); };
  }, []);
  const data = useMemo(() => (ready ? buildEvents(today, custom, hiddenKeys) : { all: [], upcoming: [], past: [] }), [ready, today, custom, hiddenKeys]);
  const index = useMemo(() => new Map(data.all.map((e) => [e.id, e])), [data]);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), /couldn|⚠️|error|failed|not saved/i.test(msg) ? 5000 : 3000);
  }, []);

  const value: Ctx = {
    ready, customLoaded, today, ...data, hiddenKeys, reloadHidden,
    byId: (id) => index.get(id),
    city,
    setCity: (c) => { setCityState(c); store.set("mt-city", c); },
    inCity: (e) => city === "all" || e.city === city,
    isSaved: (id) => saved.includes(id),
    savedIds: saved,
    toggleSave: (id) => {
      setSaved((s) => {
        const on = !s.includes(id);
        const next = on ? [...s, id] : s.filter((x) => x !== id);
        store.set("mt-saved", next);
        toast(on ? "♥ Saved to your plans" : "Removed from saved");
        return next;
      });
    },
    requests,
    addRequest: (r) => setRequests((l) => { const next = [r, ...l.filter((x) => x.id !== r.id)]; store.set("mt-requests", next); return next; }),
    toast,
    confirm: confirmFn,
    reloadCustom: () => { const from = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10); getSupabase()?.from("custom_plans").select("*").gte("starts_on", from).then(({ data }) => setCustom((data as CustomPlan[]) ?? [])); },
  };

  return (
    <AppCtx.Provider value={value}>
      {soon && (
        <div className="soon-wrap" role="dialog" aria-modal="true" aria-label="Coming soon">
          <div className="soon-card">
            <span className="soon-em" aria-hidden="true">📍</span>
            <h2>minglos is coming to your city soon</h2>
            <p>Right now we host meetups in:</p>
            <ul>{Object.entries(CONFIG.cities).filter(([, c]) => c.live).map(([k, c]) => (
              <li key={k}><button type="button" className="btn btn-white btn-sm" onClick={() => { setCityState(k); store.set("mt-city", k); setSoon(false); }}>📍 {c.name}</button></li>))}</ul>
            <p className="muted">Pick one to look around, or follow us on Instagram to hear first when we launch near you.</p>
            <a className="btn btn-sun btn-sm" href={CONFIG.instagram} target="_blank" rel="noopener noreferrer">Follow on Instagram</a>
          </div>
        </div>
      )}
      {children}
      <AnimatePresence>
        {toastMsg && (
          <motion.div key={toastMsg} className={`toast show ${/couldn|⚠️|error|failed|not saved/i.test(toastMsg) ? "t-err" : /✓|✅|🎉|saved|sent|cancelled|updated|thanks/i.test(toastMsg) ? "t-ok" : ""}`} role={/couldn|⚠️|error|failed/i.test(toastMsg) ? "alert" : "status"}
            initial={{ y: 40, opacity: 0, x: "-50%" }} animate={{ y: 0, opacity: 1, x: "-50%" }} exit={{ y: 40, opacity: 0, x: "-50%" }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}>
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {ask && (
          <motion.div className="cfm-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => answer(false)}>
            <motion.div className="cfm" role="alertdialog" aria-modal="true" aria-labelledby="cfm-t" onClick={(e) => e.stopPropagation()}
              initial={{ y: 60, scale: 0.9, rotate: -2, opacity: 0 }} animate={{ y: 0, scale: 1, rotate: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 24 }}>
              <motion.span className="cfm-ic" aria-hidden="true" initial={{ scale: 0.3, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 12, delay: 0.08 }}>{ask.icon ?? (ask.danger ? "⚠️" : "🤔")}</motion.span>
              <h3 id="cfm-t">{ask.title}</h3>
              {ask.body && <p>{ask.body}</p>}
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
