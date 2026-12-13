"use client";
import { AnimatePresence, motion, useInView } from "framer-motion";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { CONFIG } from "@/lib/config";
import "../profile-account.css";
import { absUrl } from "@/lib/store";
import { waCall, validWaRequest, type WaReq } from "@/lib/whatsapp-login";

const WA_KEY = "mt-wa-login";
const loadWa = (): WaReq | null => { try { return JSON.parse(sessionStorage.getItem(WA_KEY) || "null"); } catch { return null; } };
const saveWa = (r: WaReq | null) => { try { r ? sessionStorage.setItem(WA_KEY, JSON.stringify(r)) : sessionStorage.removeItem(WA_KEY); } catch {} };

// Direct Google login (live domain only): Google sends an ID token straight back to minglos.in/login/,
// so Google's screen names minglos.in, not the Supabase address. Supabase then checks the token.
// Elsewhere (localhost, the old github.io address) the usual Supabase redirect is used.
const G_KEY = "mt-google-direct";
const directGoogle = () => typeof window !== "undefined" && !!CONFIG.googleClientId && window.location.origin === new URL(CONFIG.siteUrl).origin;
const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
);
const WaIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#06301A" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" /></svg>
);

const desktopLoginQuery = "(min-width: 900px) and (hover: hover) and (pointer: fine)";

function subscribeDesktopLogin(onChange: () => void) {
  const media = window.matchMedia(desktopLoginQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const isDesktopLogin = () => window.matchMedia(desktopLoginQuery).matches;
const mobileLoginSnapshot = () => false;

export default function LoginPage() {
  const auth = useAuth();
  const desktop = useSyncExternalStore(subscribeDesktopLogin, isDesktopLogin, mobileLoginSnapshot);
  const router = useRouter();
  const params = useSearchParams();
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [wa, setWa] = useState<WaReq | null>(null);
  const [waState, setWaState] = useState<"waiting" | "done" | "expired" | "error">("waiting");
  const [waMsg, setWaMsg] = useState("");
  const [left, setLeft] = useState(0);
  const [qr, setQr] = useState<string | null>(null);
  const [waPhone, setWaPhone] = useState("");
  const [waPhoneOpen, setWaPhoneOpen] = useState(false);
  const waLock = useRef(false);
  const waCancelled = useRef(false);

  const errText = params.get("error_description") || params.get("error");
  const cameBack = params.has("code");
  const resetMode = params.get("reset") === "1";   // came back from a "reset password" email
  const showWa = CONFIG.loginWithWhatsApp;

  // Already logged in → go on, exactly once. (Running again when the profile loaded used to throw away
  // the saved "next" page and bounce people to /profile/ instead of back to the plan they were booking.)
  const went = useRef(false);
  useEffect(() => {
    if (!auth.ready || !auth.session || went.current || resetMode) return;
    went.current = true;
    (async () => {
      try { sessionStorage.removeItem("mt-login-pending"); } catch {}
      router.replace(await auth.routeAfterLogin("/events/"));
    })();
  }, [auth.ready, auth.session]); // eslint-disable-line react-hooks/exhaustive-deps

  // Came back from Google with a code but no session (the browser lost the PKCE key: another
  // browser/app opened the link, or a privacy shield wiped storage). Retry once automatically:
  // Google remembers the account, so it is one tap. A second failure shows the message + button.
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!auth.ready || auth.session || !(cameBack || errText) || !auth.client) return;
    const t = setTimeout(async () => {
      const { data } = await auth.client!.auth.getSession();
      if (data.session) return;
      let tried = false; try { tried = sessionStorage.getItem("mt-login-retry") === "1"; } catch {}
      if (tried || /access_denied|cancel/i.test(errText ?? "")) return;
      try { sessionStorage.setItem("mt-login-retry", "1"); } catch {}
      setRetrying(true);
      try { const { error } = await auth.client!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: absUrl("/login/") } }); if (error) throw error; } catch { setRetrying(false); setMsg("Couldn’t restart Google login. Check your connection and try again."); }
    }, 1500);
    return () => clearTimeout(t);
  }, [auth.ready, auth.session, auth.client, cameBack, errText]);
  useEffect(() => { if (auth.session) { try { sessionStorage.removeItem("mt-login-retry"); } catch {} } }, [auth.session]);

  // Instagram / Facebook / WhatsApp in-app browsers: Google refuses to log in there.
  const [inApp, setInApp] = useState(false);
  useEffect(() => { setInApp(/Instagram|FBAN|FBAV|FB_IAB|Line\/|WhatsApp|Snapchat|; wv\)/i.test(navigator.userAgent)); }, []);

  // Came back from WhatsApp (page reloaded)? Keep waiting for the same code.
  useEffect(() => { const p = loadWa(); if (showWa && validWaRequest(p)) setWa(p); else saveWa(null); }, [showWa]);

  useEffect(() => {
    if (!showWa || !wa || !auth.client || auth.session) return;
    const client = auth.client;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    waCancelled.current = false;
    setWaState("waiting"); setWaMsg("");
    if (!/Android|iPhone|iPad/i.test(navigator.userAgent)) QRCode.toDataURL(wa.waLink, { width: 180, margin: 1 }).then((url) => { if (active) setQr(url); }).catch(() => {});
    const remaining = () => Math.max(0, Math.ceil((Date.parse(wa.expiresAt) - Date.now()) / 1000));
    const finish = (state: "expired" | "error", message: string) => {
      clearInterval(tick); saveWa(null); setWaState(state); setWaMsg(message); setQr(null);
    };
    setLeft(remaining());
    const tick = setInterval(() => setLeft(remaining()), 1000);
    const check = async () => {
      if (!active || waCancelled.current) return;
      if (!remaining()) return finish("expired", 'This code expired. Tap "Get a new code".');
      const data = await waCall(client, { action: "poll", id: wa.id, secret: wa.secret });
      if (!active || waCancelled.current) return;
      if (!data || data.status === "pending") { timer = setTimeout(check, 2500); return; }
      clearInterval(tick); saveWa(null);
      if (data.status === "done" && data.session) {
        setWaState("done"); setWaMsg("Got your message. Logging you in…");
        const { error } = await client.auth.setSession(data.session);
        if (!active || waCancelled.current) return;
        if (error) finish("error", "Couldn't open your session. Try a new code.");
        else { setWaState("done"); setWaMsg("Got your message. Logging you in…"); }
      } else if (data.status === "expired") finish("expired", 'This code expired. Tap "Get a new code".');
      else finish("error", data.error || 'That code was already used. Tap "Get a new code".');
    };
    void check();
    return () => { active = false; clearInterval(tick); clearTimeout(timer); };
  }, [wa, auth.client, auth.session, showWa]);

  // Back from direct Google login: #id_token=…&state=… (or #error=…). Check the state, then let Supabase verify the token.
  const [googleBack, setGoogleBack] = useState(false);
  // Back button from Google's page: the browser may restore this page as it was, with the button still "busy".
  useEffect(() => { const f = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); }; window.addEventListener("pageshow", f); return () => window.removeEventListener("pageshow", f); }, []);
  useEffect(() => {
    if (!auth.client) return;
    const h = new URLSearchParams(window.location.hash.slice(1));
    const token = h.get("id_token"); const err = h.get("error");
    if (!token && !err) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);   // the token never stays in the address bar
    let saved: { nonce?: string; state?: string } = {};
    try { saved = JSON.parse(sessionStorage.getItem(G_KEY) || "{}"); sessionStorage.removeItem(G_KEY); } catch {}
    if (err) { if (!/access_denied/i.test(err)) setMsg("Google login didn't finish. Please try again."); return; }
    if (!saved.nonce || saved.state !== h.get("state")) { setMsg("Google login didn't finish in this browser. Please try again."); return; }
    setGoogleBack(true);
    auth.client.auth.signInWithIdToken({ provider: "google", token: token!, nonce: saved.nonce }).then(({ error }) => {
      if (error) { setGoogleBack(false); setMsg("Google login didn't finish: " + error.message); }   // on success AuthProvider sees the session and the effect above moves on
    }).catch(() => { setGoogleBack(false); setMsg("Couldn’t finish Google login. Check your connection and try again."); });
  }, [auth.client]);

  async function google() {
    if (!auth.client || busy) return;
    try {
    try { sessionStorage.removeItem("mt-login-retry"); } catch {}
    auth.markLoginStarted();   // if Google lands us on another page, that page still routes the member
    setBusy(true);
    if (directGoogle()) {
      const nonce = randomHex(); const state = randomHex();
      try { sessionStorage.setItem(G_KEY, JSON.stringify({ nonce, state })); } catch {}
      const q = new URLSearchParams({
        client_id: CONFIG.googleClientId, redirect_uri: absUrl("/login/"), response_type: "id_token",
        scope: "openid email profile", nonce: await sha256Hex(nonce), state, prompt: "select_account",
      });
      window.location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + q.toString());
      return;
    }
    const { error } = await auth.client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: absUrl("/login/"), queryParams: { prompt: "select_account" } } });
    if (error) { setBusy(false); setMsg("Google login didn't start: " + error.message); }
    } catch { setBusy(false); setMsg("Couldn’t start Google login. Check your connection and try again."); }
  }

  async function startWa() {
    if (!showWa || !auth.client || waLock.current) return;
    if (!/^[6-9]\d{9}$/.test(waPhone)) { setMsg("Enter your 10-digit Indian WhatsApp number."); return; }
    waLock.current = true; waCancelled.current = false;
    setBusy(true); setMsg("Getting your code…");
    const data = await waCall(auth.client, { action: "start", phone: waPhone });
    waLock.current = false; setBusy(false);
    if (waCancelled.current) return;
    if (!validWaRequest(data)) return setMsg(data?.error || "WhatsApp login isn't available right now.");
    setMsg(""); saveWa(data); setWa(data);
  }
  const stopWa = () => { waCancelled.current = true; saveWa(null); setWa(null); setQr(null); setMsg(""); };

  return (
    <div className="wrap">
      <div className="auth-wrap login-layout">
        {desktop && <div className="login-desktop-note"><LoginTypingNote /></div>}
        <motion.div className="auth-card" initial={{ opacity: 0, y: 24, rotate: -1 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 200, damping: 20 }}>
          {!auth.enabled && <div className="setup-note"><b>Login isn&apos;t switched on yet.</b> Add your Supabase URL and anon key in <code>src/lib/config.ts</code>.</div>}
          {(retrying || googleBack) && !auth.session && <div className="setup-note"><span className="spinner" aria-hidden="true" /> <b>Finishing your login…</b> Google may ask you to pick your account once more.</div>}
          {auth.enabled && auth.ready && !auth.session && !retrying && (errText || cameBack) && (
            <div className="setup-note"><b>Login didn&apos;t finish.</b> {errText ? errText.replace(/\+/g, " ") : "Google sent you back, but this browser blocked the last step."}<br />
              Try again. If it keeps happening: turn off ad/tracker blocking for this site (in Brave: the lion icon → Shields off), or use Chrome or an incognito window.</div>
          )}
          {auth.enabled && inApp && !auth.session && (
            <div className="setup-note"><b>Open this page in Chrome or Safari to log in.</b> Google blocks login inside Instagram and WhatsApp.
              Tap <b>⋮</b> or <b>…</b> at the top → <b>Open in browser</b>.{" "}
              <button type="button" className="btn btn-white btn-sm" style={{ marginTop: 8 }} onClick={() => { navigator.clipboard?.writeText(window.location.href).then(() => setMsg("Link copied. Paste it in Chrome or Safari."), () => {}); }}>Copy link</button>
            </div>
          )}

          <AnimatePresence mode="wait">
            {resetMode && auth.session ? (
              <motion.section key="reset" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
                <NewPassword onDone={() => router.replace(auth.takeNext("/"))} />
              </motion.section>
            ) : !wa ? (
              <motion.section key="choose" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="brand-auth-mark" src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/brand/primary.webp`} alt="" width={150} height={106} />
                <h1>Welcome to <span className="serif">{CONFIG.brand}.</span></h1>
                <p>Log in to request seats. New here? Google creates your account in one tap, or sign up with email.</p>
                {CONFIG.loginWithGoogle && <motion.button whileTap={{ scale: 0.97 }} className="provider provider-google" type="button" disabled={!auth.enabled || busy} onClick={google}><GoogleIcon /> Continue with Google</motion.button>}
                {auth.enabled && <><div className="or">or use email</div><EmailBox showTypingNote={!desktop} /></>}
                {CONFIG.loginWithGoogle && showWa && <div className="or">or</div>}
                {showWa && !waPhoneOpen && <motion.button whileTap={{ scale: 0.97 }} className="provider wa" type="button" disabled={!auth.enabled || busy} onClick={() => setWaPhoneOpen(true)}><WaIcon /> Continue with WhatsApp</motion.button>}
                {showWa && waPhoneOpen && <div className="email-box">
                  <div className="field"><label htmlFor="wa-phone">Your WhatsApp mobile number</label>
                    <div className="phone-row"><span>+91</span><input id="wa-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={waPhone} onChange={e => setWaPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} /></div>
                  </div>
                  <p className="fine">Already a member? Sign in with Google or email and verify your number in Profile first.</p>
                  <button className="provider wa" type="button" disabled={!auth.enabled || busy} onClick={startWa}><WaIcon /> Get WhatsApp login message</button>
                </div>}
                <p className="form-msg err" role="status">{msg}</p>
              </motion.section>
            ) : (
              <motion.section key="wa" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
                <h1>Send one <span className="serif">WhatsApp.</span></h1>
                <p>Open WhatsApp, send the prefilled message from the number you entered, then return here. Only send a message you requested yourself; never forward a login code from someone else.</p>
                {waState === "waiting" && <a className="provider wa" href={wa.waLink} target="_blank" rel="noopener noreferrer"><WaIcon /> Open WhatsApp &amp; send</a>}
                <motion.div className="wa-code" initial={{ scale: 0.9 }} animate={{ scale: 1 }}><small>Your message</small><b style={{ fontSize: "0.85rem", overflowWrap: "anywhere" }}>MINGLOS LOGIN {wa.code}</b><small>to {wa.waNumber}</small></motion.div>
                {qr && waState === "waiting" && <div className="wa-qr"><small>On a computer? Scan with your phone&apos;s camera:</small>{/* eslint-disable-next-line @next/next/no-img-element */}<div id="waQrImg"><img src={qr} alt="QR code that opens WhatsApp with your login message" width={160} height={160} /></div></div>}
                {waState === "waiting" && <p className="wa-wait"><span className="spinner" aria-hidden="true" /> Waiting for your message… ({Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")})</p>}
                <p className={`form-msg ${waState === "done" ? "ok" : "err"}`} role="status">{waMsg}</p>
                <p style={{ marginTop: 14, fontSize: 14, display: "flex", gap: 16, flexWrap: "wrap" }}>
                  <button className="linkish" type="button" disabled={waState === "done"} onClick={() => { stopWa(); setWaPhoneOpen(true); }}>Get a new code</button>
                  <button className="linkish" type="button" disabled={waState === "done"} onClick={stopWa}>Back</button>
                </p>
              </motion.section>
            )}
          </AnimatePresence>
          <p className="fine login-legal">By continuing you confirm you&apos;re 18 or older and agree to our <Link href="/about/#terms" style={{ textDecoration: "underline" }}>terms</Link> and <Link href="/safety/" style={{ textDecoration: "underline" }}>house rules</Link>. We never post anything or message your contacts.</p>
        </motion.div>
      </div>
    </div>
  );
}

const LOGIN_NOTE = "Yahan tak aa hi gaye ho. Kitne single ho, woh chai pe bata dena. Login kar lo, shayad plan ban jaaye.";
const LOGIN_NOTE_LETTERS = Array.from(LOGIN_NOTE);

function LoginTypingNote() {
  const note = useRef<HTMLParagraphElement>(null);
  const inView = useInView(note, { amount: 0.4 });
  const [reducedMotion, setReducedMotion] = useState(false);
  const progress = useRef(0);
  const [shown, setShown] = useState(0);
  const keyboard = useRef<{ context: AudioContext; click: AudioBuffer } | null>(null);
  const complete = shown === LOGIN_NOTE_LETTERS.length;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    function syncPreference() {
      setReducedMotion(preference.matches);
      if (preference.matches) {
        progress.current = LOGIN_NOTE_LETTERS.length;
        setShown(progress.current);
      }
    }
    syncPreference();
    preference.addEventListener("change", syncPreference);
    return () => preference.removeEventListener("change", syncPreference);
  }, []);

  useEffect(() => {
    if (reducedMotion || complete || typeof AudioContext === "undefined") return;

    function enableAudio() {
      if (progress.current >= LOGIN_NOTE_LETTERS.length) return;
      try {
        if (!keyboard.current) {
          const context = new AudioContext();
          const click = context.createBuffer(1, Math.ceil(context.sampleRate * 0.025), context.sampleRate);
          const samples = click.getChannelData(0);
          for (let i = 0; i < samples.length; i++) {
            const age = i / context.sampleRate;
            const noise = Math.random() * 2 - 1;
            const stem = Math.sin(age * Math.PI * 2 * 420);
            samples[i] = (noise * 0.065 + stem * 0.032) * Math.exp(-age * 300);
          }
          keyboard.current = { context, click };
        }
        const { context } = keyboard.current;
        if (context.state !== "running") void context.resume().catch(() => {});
      } catch { /* The note still types when audio is unavailable. */ }
    }

    window.addEventListener("pointerup", enableAudio, { passive: true });
    window.addEventListener("touchend", enableAudio, { passive: true });
    window.addEventListener("keydown", enableAudio);
    if (navigator.userActivation?.hasBeenActive) enableAudio();
    return () => {
      window.removeEventListener("pointerup", enableAudio);
      window.removeEventListener("touchend", enableAudio);
      window.removeEventListener("keydown", enableAudio);
      const audio = keyboard.current;
      keyboard.current = null;
      if (audio) void audio.context.close().catch(() => {});
    };
  }, [complete, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || !inView || progress.current >= LOGIN_NOTE_LETTERS.length) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const letter = LOGIN_NOTE_LETTERS[progress.current++];
      setShown(progress.current);
      const audio = keyboard.current;
      if (/[A-Za-z]/.test(letter) && audio?.context.state === "running") {
        const source = audio.context.createBufferSource();
        source.buffer = audio.click;
        source.connect(audio.context.destination);
        source.start();
      }
      if (progress.current >= LOGIN_NOTE_LETTERS.length) window.clearInterval(timer);
    }, 28);
    return () => window.clearInterval(timer);
  }, [inView, reducedMotion]);

  return (
    <p ref={note} className="login-typing-note">
      <span className="sr">{LOGIN_NOTE}</span>
      <span aria-hidden="true">
        {LOGIN_NOTE_LETTERS.map((letter, index) => (
          <span key={index} className={reducedMotion || index < shown ? undefined : "login-typing-pending"}>{letter}</span>
        ))}
      </span>
    </p>
  );
}

/* ---------- email + password: log in, sign up, forgot password ---------- */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
function EmailBox({ showTypingNote }: { showTypingNote: boolean }) {
  const auth = useAuth();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [show, setShow] = useState(false); const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false); const [note, setNote] = useState<{ t: string; ok: boolean } | null>(null);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!auth.client || busy) return;
    const em = email.trim().toLowerCase();
    if (!EMAIL_RE.test(em)) return setNote({ t: "Enter a valid email address.", ok: false });
    if (mode !== "forgot" && pw.length < 8) return setNote({ t: "Password must be at least 8 characters.", ok: false });
    setBusy(true); setNote(null);
    try {
      if (mode === "login") {
        const { error } = await auth.client.auth.signInWithPassword({ email: em, password: pw });
        if (error) setNote({ t: /confirm/i.test(error.message) ? "Please confirm your email first. Check your inbox (and spam) for our link." : /invalid/i.test(error.message) ? "Wrong email or password. Forgot it? Tap \"Forgot password\"." : error.message, ok: false });
        // success → the login page sees the new session and sends you on
      } else if (mode === "signup") {
        if (!adult) { setBusy(false); return setNote({ t: "Please confirm you're 18 or older to create an account.", ok: false }); }
        const { data, error } = await auth.client.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: absUrl("/login/") } });
        if (error) setNote({ t: /already|registered/i.test(error.message) ? "This email already has an account. Log in instead." : error.message, ok: false });
        else if (data.user && (data.user.identities?.length ?? 1) === 0) setNote({ t: "This email already has an account. Log in instead (or use Google if you signed up with it).", ok: false });
        else if (!data.session) setNote({ t: "Almost done! We sent a link to " + em + ". Open it on this phone to finish signing up.", ok: true });
      } else {
        const { error } = await auth.client.auth.resetPasswordForEmail(em, { redirectTo: absUrl("/login/?reset=1") });
        setNote(error ? { t: error.message, ok: false } : { t: "If that email has an account, a reset link is on its way. Check your inbox (and spam).", ok: true });
      }
    } catch { setNote({ t: "Network problem. Try again.", ok: false }); }
    setBusy(false);
  }

  const tabs: [typeof mode, string][] = [["login", "Log in"], ["signup", "Sign up"]];
  return (
    <form className="email-box" onSubmit={submit} noValidate>
      {mode !== "forgot" && <div className="auth-seg" role="tablist">{tabs.map(([m, l]) => (
        <button key={m} type="button" disabled={busy} role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => { setMode(m); setNote(null); }}>{l}</button>
      ))}</div>}
      {mode === "forgot" && <p style={{ margin: "0 0 8px" }}><b>Reset your password.</b> We&apos;ll email you a link.</p>}
      <div className="field"><label htmlFor="em">Email</label><input id="em" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required /></div>
      {mode !== "forgot" && <div className="field"><label htmlFor="pw">Password</label>
        <div className="pw-wrap"><input id="pw" type={show ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} placeholder={mode === "signup" ? "At least 8 characters" : ""} required />
          <button type="button" className="pw-eye" onClick={() => setShow((x) => !x)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button></div></div>}
      {mode === "signup" && <label className="check" style={{ margin: "4px 0 10px" }}><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> I&apos;m 18 or older and agree to the <Link href="/about/#terms" style={{ textDecoration: "underline" }}>terms</Link></label>}
      <motion.button whileTap={{ scale: 0.97 }} className="btn btn-ink btn-block" type="submit" disabled={busy}>
        {busy ? "Please wait…" : mode === "login" ? "Log in →" : mode === "signup" ? "Create account →" : "Send reset link →"}
      </motion.button>
      <p className="login-email-actions">
        {mode === "login" && <button type="button" className="linkish" disabled={busy} onClick={() => { setMode("forgot"); setNote(null); }}>Forgot password?</button>}
        {mode === "forgot" && <button type="button" className="linkish" disabled={busy} onClick={() => { setMode("login"); setNote(null); }}>← Back to log in</button>}
      </p>
      {note && <p className={`form-msg ${note.ok ? "ok" : "err"}`} role="status">{note.t}</p>}
      {mode === "login" && showTypingNote && <LoginTypingNote />}
    </form>
  );
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const auth = useAuth(); const { toast } = useApp();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (pw.length < 8) return setErr("Password must be at least 8 characters.");
    if (pw !== pw2) return setErr("The two passwords don't match.");
    if (busy || !auth.client) return;
    setBusy(true); setErr("");
    try { const { error } = await auth.client.auth.updateUser({ password: pw });
      if (error) throw error; toast("Password updated ✓"); onDone();
    } catch { setErr("Couldn’t update your password. Check your connection and retry."); } finally { setBusy(false); }
  }
  return (
    <form className="email-box" onSubmit={save} noValidate>
      <h1>New <span className="serif">password.</span></h1>
      <div className="field"><label htmlFor="np">New password</label><input id="np" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" /></div>
      <div className="field"><label htmlFor="np2">Type it again</label><input id="np2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      <button className="btn btn-ink btn-block" type="submit" disabled={busy}>{busy ? "Saving…" : "Save password →"}</button>
      {err && <p className="form-msg err" role="status">{err}</p>}
    </form>
  );
}
