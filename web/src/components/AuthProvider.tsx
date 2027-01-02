"use client";
// Login state (Supabase Auth). If login is switched off in config, everything here is a no-op.
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { queueGaSignup } from "@/lib/ga4";
import { recordConversionSignup } from "@/lib/conversion-attribution";
import { disconnectDevicePush } from "@/lib/push-device";
import { loginReturnPath, safeReturnPath, whatsappContact } from "@/lib/profile-validation";
import { getSupabase, loginEnabled } from "@/lib/supabase";
import { CONFIG } from "@/lib/config";

export type Me = {
  id: string; display_name: string; avatar_url: string | null; city_slug: string | null; role: string;
  is_host: boolean; profile_score: number; profile_complete: boolean; phone_verified: boolean; email_verified: boolean;
  /** The 4 things a new member is asked for right after their first login (Instagram is optional). */
  setup?: Setup;
};
export type Setup = { name: boolean; photo: boolean; phone: boolean; city: boolean };
/** How many of the 4 setup details are still missing (0 when unknown, so nobody is sent anywhere by mistake). */
export const setupLeft = (m: Me | null | undefined) => (m?.setup ? Object.values(m.setup).filter((v) => !v).length : 0);
const skipKey = (uid: string) => `mt-setup-skip-${uid}`;
/** "Skip for now": no setup page after login for 3 days (a small reminder still shows). */
export const skipSetup = (uid: string) => { try { localStorage.setItem(skipKey(uid), String(Date.now() + 3 * 864e5)); } catch {} };
const setupSkipped = (uid: string) => { try { return Number(localStorage.getItem(skipKey(uid)) || 0) > Date.now(); } catch { return false; } };
/** Team access: main admin (everything) or city admin (only these cities). */
export type Team = { is_super: boolean; cities: string[] };
type Ctx = {
  enabled: boolean; ready: boolean; loggingOut: boolean; team: Team | null;
  client: SupabaseClient | null; session: Session | null; me: Me | null;
  refreshMe: () => Promise<Me | null>;
  logout: () => Promise<void>;
  requireLogin: (next?: string) => boolean;   // true if logged in; otherwise goes to /login/
  rememberNext: (url: string) => void; takeNext: (fallback?: string) => string;
  /** Where to go right after a login: the short profile setup for a member who still misses name, photo,
   *  mobile or city (unless they skipped it lately), otherwise the page they wanted, otherwise Explore. */
  routeAfterLogin: (fallback?: string) => Promise<string>;
  /** Called when a login is started on this tab, so the page we land on after Google knows to route the member. */
  markLoginStarted: () => void;
};
const AuthCtx = createContext<Ctx | null>(null);
export const useAuth = () => { const c = useContext(AuthCtx); if (!c) throw new Error("useAuth outside AuthProvider"); return c; };

const NEXT_KEY = "mt-after-login";
const PENDING_KEY = "mt-login-pending";
const SETUP_PATH = "/profile/?welcome=1";
export const CONTACT_PATH = "/profile/?contact=1";
// Phone-only sign-ins must also verify an email before entering the account.
export const contactComplete = (m: Me | null | undefined) => !!m?.setup?.phone && !!m.email_verified;
export const accountContactComplete = contactComplete;

const WA_RESEND_KEY = "mt-wa-resend-at";
const WA_RESEND_MS = 90_000;
function storedWhatsAppResendAt() {
  try { const value = Number(localStorage.getItem(WA_RESEND_KEY)); return Number.isFinite(value) ? value : 0; } catch { return 0; }
}
// One browser-wide cooldown, shared by login and phone verification; no phone or code stored.
export function useWhatsAppCooldown() {
  const until = useRef(0);
  const [wait, setWait] = useState(0);
  const refresh = useCallback(() => {
    until.current = Math.max(until.current, storedWhatsAppResendAt());
    setWait(Math.max(0, Math.ceil((until.current - Date.now()) / 1000)));
  }, []);
  useEffect(() => {
    if (!CONFIG.loginWithWhatsApp) return;
    refresh();
    const timer = setInterval(refresh, 500);
    window.addEventListener("storage", refresh);
    return () => { clearInterval(timer); window.removeEventListener("storage", refresh); };
  }, [refresh]);
  const canSend = () => Date.now() >= Math.max(until.current, storedWhatsAppResendAt());
  const startCooldown = () => {
    until.current = Date.now() + WA_RESEND_MS;
    try { localStorage.setItem(WA_RESEND_KEY, String(until.current)); } catch {}
    refresh();
  };
  return { wait, canSend, startCooldown };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  useEffect(() => { setLoggingOut(false); }, [path]);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<{ uid: string; me: Me | null } | null>(null);
  const me = profile?.uid === session?.user.id ? profile?.me ?? null : null;
  const [ready, setReady] = useState(!loginEnabled);
  const [team, setTeam] = useState<Team | null>(null);
  const signupTracked = useRef<string | null>(null);
  useEffect(() => {
    if (!client || !session || signupTracked.current === session.user.id || Date.now() - Date.parse(session.user.created_at) > 30*60_000) return;
    signupTracked.current = session.user.id;
    recordConversionSignup(client, me?.city_slug);
    void queueGaSignup(Date.parse(session.user.created_at));
  }, [client, session, me]);

  // One profile load per logged-in user: the initial session, SIGNED_IN and TOKEN_REFRESHED events all
  // arrive within the first second and used to load the profile three times. `force` reloads (after saving).
  const profileGeneration = useRef(0);
  const inflight = useRef<{ uid: string; p: Promise<Me | null> } | null>(null);
  const loadMe = useCallback(async (c: SupabaseClient | null, s: Session | null, force = false): Promise<Me | null> => {
    if (!c || !s) { profileGeneration.current++; inflight.current = null; setProfile(null); setTeam(null); return null; }
    if (!force && inflight.current?.uid === s.user.id) return inflight.current.p;
    if (inflight.current?.uid !== s.user.id) { setProfile(null); setTeam(null); }
    const generation = ++profileGeneration.current;
    const p = (async () => {
      const [{ data, error }, t] = await Promise.all([c.rpc("me"), c.rpc("my_team_access")]);
      const m = error ? null : ((Array.isArray(data) ? data[0] : data) as Me) || null;
      // me() resolves the session to users.id. user_private.user_id is not auth.uid().
      if (m?.id) {
        const pr = await c.from("user_private").select("full_name,phone").eq("user_id", m.id).maybeSingle();
        if (!pr.error) m.setup = { name: !!pr.data?.full_name?.trim(), photo: !!m.avatar_url, phone: !!whatsappContact(pr.data?.phone), city: !!m.city_slug };
      }
      const tm = t.error ? null : ((Array.isArray(t.data) ? t.data[0] : t.data) as Team) || null;
      if (generation !== profileGeneration.current) {
        const latest = inflight.current;
        return latest?.uid === s.user.id ? latest.p : null;
      }
      setTeam(tm && (tm.is_super || tm.cities?.length) ? tm : null);
      setProfile({ uid: s.user.id, me: m }); return m;
    })();
    inflight.current = { uid: s.user.id, p };
    p.catch(() => { if (inflight.current?.p === p) inflight.current = null; });
    return p;
  }, []);

  useEffect(() => {
    const c = getSupabase();
    if (!c) return;
    setClient(c);
    let alive = true;
    c.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      try { await loadMe(c, data.session); } finally { if (alive) setReady(true); }
    }).catch(() => { if (alive) setReady(true); });
    const { data: sub } = c.auth.onAuthStateChange((evt, s) => {
      setSession(s);
      // Never await Supabase calls inside this callback (it holds Supabase's login lock).
      setTimeout(() => {
        void loadMe(c, s).catch(() => {});
        // Google sometimes lands people on the home page instead of /login/. Still send them back to
        // the plan they were booking (the login page does this itself when that's where they landed).
        if (evt === "SIGNED_IN" && !/\/login\/?$/.test(window.location.pathname)) {
          // only right after a login this tab started (Supabase also says SIGNED_IN when an old session wakes up)
          let pending = false;
          // a login started in the last 10 minutes (a cancelled Google login must not route the member later)
          try { pending = Number(sessionStorage.getItem(PENDING_KEY) || 0) > Date.now() - 10 * 6e4; sessionStorage.removeItem(PENDING_KEY); } catch {}
          if (pending) { void routeAfter(c, s, "").then((to) => { if (to) router.replace(to); }); return; }
          // Session recovery on the contact form must not consume the pending booking URL.
          if (/\/profile\/?$/.test(location.pathname) && new URLSearchParams(location.search).get("contact")==="1") return;
          let next: string | null = null;
          try { next = sessionStorage.getItem(NEXT_KEY); if (next) sessionStorage.removeItem(NEXT_KEY); } catch {}
          if (next) { const safe = safeReturnPath(next, ""); if (safe) router.replace(safe); }
        }
      }, 0);
    });
    // a member who was just made a sub-admin (or host) gets the new menu when they come back to the tab
    let lastCheck = Date.now();
    const onBack = async () => {
      if (document.hidden || Date.now() - lastCheck < 30000) return;
      lastCheck = Date.now();
      try { const { data } = await c.auth.getSession();
        if (data.session) void loadMe(c, data.session, true).catch(() => {});
      } catch { /* retry when this tab becomes active again */ }
    };
    document.addEventListener("visibilitychange", onBack); window.addEventListener("focus", onBack);
    return () => { alive = false; sub.subscription.unsubscribe(); document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); };
  }, [loadMe]); // eslint-disable-line react-hooks/exhaustive-deps

  const rememberNext = (url: string) => { try { sessionStorage.setItem(NEXT_KEY, safeReturnPath(url, "/events/")); } catch {} };
  const takeNext = (fallback = "/events/") => {
    let u: string | null = null;
    try { u = sessionStorage.getItem(NEXT_KEY); sessionStorage.removeItem(NEXT_KEY); } catch {}
    // same-site paths only, and never the setup page itself (that would show the form again after saving)
    return u && !u.startsWith(SETUP_PATH) && !u.startsWith(CONTACT_PATH) ? safeReturnPath(u, fallback) : fallback;
  };
  // the saved page is kept while the member fills in the setup, and used when they finish or skip it
  async function routeAfter(c: SupabaseClient | null, s: Session | null, fallback: string) {
    const m = await loadMe(c, s).catch(() => null);
    if (s?.user.phone && (!s.user.email_confirmed_at || !m?.email_verified)) return CONTACT_PATH;
    if (m && !accountContactComplete(m)) return CONTACT_PATH;
    if (m && setupLeft(m) > 0 && !setupSkipped(m.id)) return SETUP_PATH;
    return takeNext(fallback);
  }

  const value: Ctx = {
    enabled: loginEnabled, ready, loggingOut, client, session, me, team,
    refreshMe: () => loadMe(client, session, true),
    logout: async () => {
      setLoggingOut(true);
      try {
      await disconnectDevicePush(client);
      if (client) { const { error } = await client.auth.signOut({ scope: "local" });
        if (error) { const { data } = await client.auth.getSession(); if (data.session) throw error; } }
      profileGeneration.current++; inflight.current = null; setSession(null); setProfile(null); setTeam(null);
      try { [NEXT_KEY, PENDING_KEY, "mt-wa-login", "mt-google-direct", "mt-login-retry"].forEach(k => sessionStorage.removeItem(k)); } catch {}
      router.push("/");
      } catch (error) { setLoggingOut(false); throw error; }
    },
    requireLogin: (next) => {
      if (!loginEnabled) return true;
      if (session) return true;
      rememberNext(next ?? loginReturnPath(window.location, process.env.NEXT_PUBLIC_BASE_PATH));
      router.push("/login/");
      return false;
    },
    rememberNext, takeNext,
    routeAfterLogin: (fallback = "/events/") => routeAfter(client, session, fallback),
    markLoginStarted: () => { try { sessionStorage.setItem(PENDING_KEY, String(Date.now())); } catch {} },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

/** A random id for this browser, used to count swipe interest without login. */
export function deviceId(): string {
  let id: string | null = null;
  try { id = localStorage.getItem("mt-device"); } catch {}
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID();
    try { localStorage.setItem("mt-device", id); } catch {}
  }
  return id;
}
