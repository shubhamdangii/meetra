"use client";
import { responsiveImage } from "@/lib/responsive-images";
// /host/: approved hosts get their Host desk; everyone else sees a short host application
// (name, city, mobile, optional email / Instagram / reason). No event details are asked for.
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "@/lib/usePhoneLayout";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { useMyHost } from "../host/useMyHost";
const HostDesk = lazy(() => import("../host/HostDesk").then(m => ({ default: m.HostDesk })));
import { WhatsAppDone } from "../ui";
import { CONFIG } from "@/lib/config";
import { whatsappLink } from "@/lib/events";
import { useFeaturedReviews, useHostCount } from "@/lib/publicData";

type App = { id: number; city_slug: string; status: string; team_note: string | null; created_at: string };
const OPEN = ["applied", "shortlisted", "call_scheduled", "trial", "waitlisted"];
const STEPS = ["Application received", "Verification call", "Host approved"];
const DRAFT_KEY = "mt-host-draft";
type Form = { name: string; city: string; phone: string; email: string; instagram: string; reason: string };
const QUESTIONS: { key: keyof Form; title: string; hint: string; optional?: boolean }[] = [
  { key: "name", title: "What's your full name?", hint: "Let's start with a quick introduction." },
  { key: "city", title: "Which city would you like to host in?", hint: "Choose the city where you'll bring people together." },
  { key: "phone", title: "What's your mobile number?", hint: "We'll call this number for a quick verification." },
  { key: "email", title: "What's your email address?", hint: "Share an email if you'd like us to reach you there.", optional: true },
  { key: "instagram", title: "What's your Instagram username?", hint: "Help us get to know you a little better.", optional: true },
  { key: "reason", title: "Why do you want to become a Minglos Host?", hint: "Tell us a little about yourself and the experiences you'd love to host.", optional: true },
];
const cleanPhone = (p: string) => p.replace(/[\s-]/g, "").replace(/^(\+91|0091|91(?=\d{10}$)|0)/, "");
const cleanInsta = (i: string) => i.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/$/, "");

/** /host/: approved hosts get their Host desk; everyone else sees the application. */
export function HostPage() {
  const auth = useAuth();
  // Live: when the team changes this person's application, load it (and host access) again, no page refresh.
  // Also on (re)connect, when the internet comes back and when the tab is opened again, so nothing is missed.
  const [rev, setRev] = useState(0);
  const uid = auth.me?.id;
  useEffect(() => {
    if (!auth.client || !uid) return;
    const bump = () => setRev((r) => r + 1);
    const ch = auth.client.channel(`host-app-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "host_applications", filter: `user_id=eq.${uid}` }, bump)
      .subscribe((s) => { if (s === "SUBSCRIBED") bump(); });
    const onShow = () => { if (document.visibilityState === "visible") bump(); };
    window.addEventListener("online", bump); document.addEventListener("visibilitychange", onShow);
    return () => { auth.client?.removeChannel(ch); window.removeEventListener("online", bump); document.removeEventListener("visibilitychange", onShow); };
  }, [auth.client, uid]);
  const host = useMyHost(rev);
  if (auth.enabled && auth.session && host === undefined) return <div data-page-pending="true" className="skeleton" style={{ minHeight: 320, marginBottom: 40 }} />;
  if (host === "error") return <HostLoadError label="host access" retry={() => setRev(r => r + 1)} />;
  if (host && host.status === "active") return <HostDeskBoundary key={host.id}><Suspense fallback={<div data-page-pending="true" className="skeleton" style={{minHeight:320}} />}><HostDesk key={host.id} host={host} /></Suspense></HostDeskBoundary>
  if (host) return (
    <div className="wrap"><div className="setup-note" style={{ margin: "40px auto", maxWidth: 520 }}>
      <b>Your host access is paused.</b> The minglos team has switched your host profile off for now, so the Host desk is closed.
      Email the team at {CONFIG.email} if you think this is a mistake.</div></div>
  );
  return <HostApply key={auth.session?.user.id ?? "guest"} rev={rev} />;
}

// A failed chunk download should offer recovery rather than strand the host.
class HostDeskBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <HostLoadError label="host dashboard" retry={() => window.location.reload()} /> : this.props.children;
  }
}

function HostLoadError({ label, retry }: { label: string; retry: () => void }) {
  return <div className="wrap"><div className="setup-note" role="alert">
    <p>Couldn’t load your {label}.</p>
    <button type="button" className="btn btn-white btn-sm" onClick={retry}>Retry</button>
  </div></div>;
}

function HostApply({ rev }: { rev: number }) {
  const { city, toast, confirm, cities, cityEventSummary, all, today } = useApp();
  const guestReviews = useFeaturedReviews(city);
  const hostCount = useHostCount(city);
  const liveCities = cities.filter((c) => c.is_live);
  const cityName = liveCities.find((c) => c.slug === city)?.name ?? "your city";
  const realPlans = all.filter((e) => e.key.startsWith("x") && e.city === city && !!e.image).slice(0, 3);
  const upcomingRealCount = all.filter((e) => e.key.startsWith("x") && e.city === city && e.date >= today).length;
  const realReviews = guestReviews.data.filter((r) => r.comment?.trim()).slice(0, 3);
  const auth = useAuth();
  const [f, setF] = useState<Form>({ name: "", city: "", phone: "", email: "", instagram: "", reason: "" });
  const [step, setStep] = useState(0);
  const phone = usePhoneLayout();
  const [submittedHere, setSubmittedHere] = useState(false);
  const question = QUESTIONS[step];
  const last = step === QUESTIONS.length - 1;
  const formRef = useRef<HTMLFormElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(false);
  const focusResult = useCallback((node: HTMLDivElement | null) => { node?.focus({preventScroll:true}); }, []);
  const draftFields = useRef(new Set<keyof Form>());
  const submitting = useRef(false);
  const [app, setApp] = useState<App | null | undefined>(undefined);   // undefined = loading
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [bad, setBad] = useState<keyof Form | "">("");   // the field the error is about (aria-invalid)
  const loaded = useRef({ name: "", email: "", instagram: "" });   // what the profile already had
  const fail = (field: keyof Form | "", msg: string) => {
    setBad(field); setErr(msg);
    const target = QUESTIONS.findIndex(q => q.key === field);
    if (target >= 0 && target !== step) { focusStep.current = true; setStep(target); }
  };
  const go = (next: number) => { setErr(""); setBad(""); focusStep.current = true; setStep(next); };
  const focusCurrent = useCallback(() => {
    if (!focusStep.current || !formRef.current) return;
    focusStep.current = false;
    questionRef.current?.focus({ preventScroll: true });
    if (!window.matchMedia("(max-width: 767px)").matches) formRef.current.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  const attachForm = useCallback((node: HTMLFormElement | null) => {
    formRef.current = node;
    if (node && focusStep.current) requestAnimationFrame(() => { if (formRef.current === node) focusCurrent(); });
  }, [focusCurrent]);
  useEffect(() => { focusCurrent(); }, [step, app, loadFailed, focusCurrent]);
  const [waText, setWaText] = useState<string | null>(null);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => { setErr(""); setBad(""); setF((x) => ({ ...x, [k]: e.target.value })); };
  const phoneLocked = !!auth.me?.phone_verified;   // a verified number stays as it is

  // city follows the one chosen in the header until the person picks one here
  const [cityTouched, setCityTouched] = useState(false);
  useEffect(() => { if (!cityTouched && CONFIG.cities[city]?.live) setF((x) => (x.city === city ? x : { ...x, city })); }, [city, cityTouched]);
  // a form typed before logging in comes back
  useEffect(() => {
    try {
      const d = sessionStorage.getItem(DRAFT_KEY);
      if (d) {
        const draft = JSON.parse(d) as Partial<Form> & { step?: number };
        if (draft.city) setCityTouched(true);
        draftFields.current = new Set(QUESTIONS.map(q => q.key).filter(key => typeof draft[key] === "string"));
        setF(x => Object.fromEntries(QUESTIONS.map(({key}) => [key, typeof draft[key] === "string" ? draft[key] : x[key]])) as Form);
        if (Number.isInteger(draft.step) && draft.step! >= 0 && draft.step! < QUESTIONS.length) {
          focusStep.current = true; setStep(draft.step!);
        }
        // Keep a guest draft until sign-in returns, even if the guest refreshes.
        if (auth.session) sessionStorage.removeItem(DRAFT_KEY);
      }
    } catch {}
  }, [auth.session?.user.id]);

  const seq = useRef(0); const filled = useRef(false);
  const load = useCallback(async () => {
    if (!auth.client || !auth.me) { setApp(auth.ready ? null : undefined); return; }
    const n = ++seq.current;
    try {
      const [application, profile] = await Promise.all([
        auth.client.from("host_applications").select("id,city_slug,status,team_note,created_at").eq("user_id", auth.me.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        auth.client.from("user_private").select("full_name,phone,email,instagram_url").eq("user_id", auth.me.id).maybeSingle(),
      ]);
      if (n !== seq.current) return;   // a newer load is on its way
      if (application.error || profile.error) { setLoadFailed(true); return; }
      setLoadFailed(false);
      setApp((application.data as App) ?? null);
      if (filled.current) return;   // never refill fields the person cleared or is typing in
      filled.current = true;
      const pr = (profile.data ?? {}) as { full_name?: string | null; phone?: string | null; email?: string | null; instagram_url?: string | null };
      const me = auth.me.display_name && auth.me.display_name !== "New member" ? auth.me.display_name : "";
      loaded.current = { name: pr.full_name || "", email: pr.email || "", instagram: pr.instagram_url ? cleanInsta(pr.instagram_url) : "" };
      setF((x) => ({
        ...x,
        name: x.name || pr.full_name || me,
        phone: auth.me?.phone_verified ? cleanPhone(pr.phone ?? "") : x.phone || (pr.phone ? cleanPhone(pr.phone) : ""),
        email: draftFields.current.has("email") ? x.email : x.email || pr.email || auth.session?.user.email || "",
        instagram: draftFields.current.has("instagram") ? x.instagram : x.instagram || (pr.instagram_url ? cleanInsta(pr.instagram_url) : ""),
      }));
    } catch {
      if (n === seq.current) setLoadFailed(true);
    }
  }, [auth.client, auth.me, auth.ready, auth.session]);
  useEffect(() => { load(); }, [load, rev]);

  function validate(key: keyof Form) {
    if (key === "name" && f.name.trim().length < 2) return "Enter your full name.";
    if (key === "city" && !liveCities.some(c => c.slug === f.city)) return "Select your city.";
    if (key === "phone" && !phoneLocked && !/^[6-9]\d{9}$/.test(cleanPhone(f.phone))) return "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.";
    if (key === "email" && f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return "Check your email address, or leave it empty.";
    if (key === "instagram" && cleanInsta(f.instagram) && !/^[A-Za-z0-9._]{1,30}$/.test(cleanInsta(f.instagram))) return "Instagram usernames use letters, numbers, dots and underscores only.";
    return "";
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy || submitting.current) return;
    const message = validate(question.key);
    if (message) return fail(question.key, message);
    if (!last) { go(step + 1); return; }
    // Revalidate all answers at submission, including after a login or profile refresh.
    for (const { key } of QUESTIONS) {
      const message = validate(key);
      if (message) return fail(key, message);
    }
    const phone = cleanPhone(f.phone), insta = cleanInsta(f.instagram), email = f.email.trim();
    if (!auth.enabled) {
      const c = CONFIG.cities[f.city]?.name ?? f.city;
      setSubmittedHere(true);
      setWaText(`Hi! I'd like to become a ${CONFIG.brand} host.\n\nName: ${f.name.trim()}\nCity: ${c}\nMobile: +91 ${phone}${email ? "\nEmail: " + email : ""}${insta ? "\nInstagram: @" + insta : ""}${f.reason.trim() ? "\nWhy: " + f.reason.trim() : ""}`);
      return;
    }
    if (!auth.session) { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...f, step })); } catch {} auth.requireLogin("/host/"); return; }
    if (!auth.client || !auth.me) return fail("", "Still loading your account. Try again in a second.");
    submitting.current = true; setBusy(true); setErr(""); setBad("");
    try {
    // Mobile, email and Instagram live in the profile row made at sign-up (the admin approval reads them there).
    // Only changed, non-empty values are sent, so leaving an optional field empty never wipes the profile.
    const pri: Record<string, string> = {};
    if (f.name.trim() && f.name.trim() !== loaded.current.name) pri.full_name = f.name.trim();
    if (email && email.toLowerCase() !== loaded.current.email.toLowerCase()) pri.email = email;
    if (insta && insta.toLowerCase() !== loaded.current.instagram.toLowerCase()) pri.instagram_url = `https://instagram.com/${insta}`;
    if (!phoneLocked) pri.phone = "+91" + phone;
    if (Object.keys(pri).length) {
      const saved = await auth.client.from("user_private").update(pri).eq("user_id", auth.me.id).select("user_id");
      if (saved.error || !saved.data?.length) { setBusy(false); return fail("", "Could not save your details" + (saved.error ? ": " + saved.error.message : ". Open your profile once, then try again.")); }
    }
    const { error } = await auth.client.from("host_applications").insert({ city_slug: f.city, pitch: f.reason.trim() || null });
    if (error) return fail("", /one_open|duplicate|unique/i.test(error.message) ? "You already have an open application." : /already a (meetra|minglos) host/i.test(error.message) ? "You're already a host. Reload to open your Host Dashboard." : error.message);
    setSubmittedHere(true);
    await load();
    if (!window.matchMedia("(max-width: 767px)").matches) window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { fail("", "Couldn’t submit your application. Please retry."); } finally { submitting.current = false; setBusy(false); }
  }

  async function withdraw() {
    if (!app || !auth.client) return;
    if (!(await confirm({ title: "Withdraw your host application?", body: "You can apply again later.", danger: true, ok: "Yes, withdraw", cancel: "Keep it" }))) return;
    const { error } = await auth.client.from("host_applications").update({ status: "withdrawn" }).eq("id", app.id);
    if (error) return toast("Couldn't withdraw: " + error.message);
    toast("Application withdrawn"); load();
  }

  const open = !!app && OPEN.includes(app.status);
  const atCall = app?.status === "call_scheduled" || app?.status === "trial";
  const currentStep = atCall ? 1 : 0;
  if (loadFailed) return <HostLoadError label="host application" retry={() => void load()} />;
  const inlineResult = phone && submittedHere && (open || !!waText);
  const applicationStatus = open ? (<motion.div key="done" className="host-done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
              <span className={`host-status s-${atCall ? "call_scheduled" : "applied"}`}>{STEPS[currentStep]}</span>
              <ol className="host-track" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }} aria-label="Application progress">
                {STEPS.map((label, i) => (
                  <li key={label} className={i < currentStep ? "done" : i === currentStep ? "now" : ""} aria-current={i === currentStep ? "step" : undefined}>
                    <span className="dot">{i < currentStep ? "✓" : i + 1}</span><span className="lbl">{label}</span>
                  </li>
                ))}
              </ol>
              <h1>{atCall ? "Your verification call" : "Your host application is in"}</h1>
              <p>{atCall ? "After your call, a Minglos admin can approve your application and open your Host Desk." : "The Minglos team will contact you for a verification call."}</p>
              <p className="muted">Application reference: HOST-{app!.id} · {app!.status === "waitlisted" ? "Waitlisted" : atCall ? "Verification stage" : "Under review"}</p>
              <small className="muted">Applied for {CONFIG.cities[app!.city_slug]?.name ?? app!.city_slug} on {new Date(app!.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</small>
              <p className="muted">{app!.status==="waitlisted" ? "The team will contact you when a hosting opportunity is available." : atCall ? "Keep your phone available. If you haven’t received call details, contact the team with your reference." : "The team will contact you on your registered number. No action is needed until then."} No confirmed reply date yet.</p><a className="btn btn-white btn-sm" href={`mailto:${CONFIG.email}?subject=${encodeURIComponent("Host application HOST-"+app!.id)}`}>Ask about your application</a>
              {app!.team_note && <div className="team-note"><b>Note from the team:</b> {app!.team_note}</div>}
              <button className="linkish" type="button" onClick={withdraw}>Withdraw application</button>
            </motion.div>) : null;
  const formerHost = app?.status === "approved";   // approved before, but the host profile was removed since
  return (
    <section className="host-apply">
      <AnimatePresence mode="wait">
        {waText && !inlineResult ? <WhatsAppDone key="wa" text={waText} heading="One last tap" link={whatsappLink(waText)} />
          : app === undefined && auth.enabled && auth.session ? <div key="load" className="skeleton" style={{ minHeight: 420 }} />
          : formerHost ? (
            <motion.div key="former" className="host-done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <span className="host-status">Host access off</span>
              <h1>Your host access is switched off</h1>
              <p>You were approved as a host before, but your host profile is not active now. Email the team at {CONFIG.email} to switch it back on.</p>
            </motion.div>
          ) : open && !inlineResult ? (
            applicationStatus
          ) : (
            <div key="form" className="creator-page">
              {app?.status==="rejected" && <div className="host-done"><h2>Application not approved</h2><p>You can apply again with an updated introduction.</p>{app.team_note&&<p className="team-note">{app.team_note}</p>}<a href="#host-application">Start a new application</a></div>}
              <section className="creator-hero" aria-labelledby="host-apply-title">
                <div className="creator-hero-copy">
                  <span className="eyebrow">Create with Minglos · {cityName}</span>
                  <h1 id="host-apply-title">Host your own <span className="serif">meetup.</span></h1>
                  <p>{app?.status === "rejected" ? "You’re welcome to apply again. Tell us what you’d love to bring to your city." : "Turn the thing you love into a plan people can join. We’ll help you shape it, share it and host it."}</p>
                  <div className="creator-actions"><a className="btn btn-sun" href="#host-application" onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) requestAnimationFrame(() => questionRef.current?.focus({ preventScroll: true })); }}>{inlineResult ? "View application status" : "Start host application"} <span aria-hidden="true">↗</span></a><a className="creator-secondary" href="#creator-how">See how it works</a></div><p className="mg-host-help">About 2 minutes · <Link href="/guides/host-a-meetup/">First-time host checklist</Link></p>
                  <div className="creator-tags" aria-label="Ideas you could host"><span>Dinners</span><span>Game nights</span><span>City walks</span><span>Workshops</span></div>
                </div>
                <div className="creator-hero-visual" aria-label="Minglos plans in your city">
                  {realPlans.length ? <>
                    {realPlans.map((plan, i) => <figure className={`creator-photo creator-photo-${i + 1}`} key={plan.id}>
                      <img src={plan.image!} {...responsiveImage(plan.image!, "(max-width: 600px) 90vw, 480px")} decoding="async" alt={plan.title} loading={i === 0 ? "eager" : "lazy"} />
                      <figcaption>{plan.title}</figcaption>
                    </figure>)}
                  </> : <div className="creator-visual-note"><span aria-hidden="true">✳</span><b>Good plans start with one idea.</b><small>Bring your people together in {cityName}.</small></div>}
                </div>
              </section>

              {inlineResult ? <div id="host-application" className="host-inline-result" role="status" tabIndex={-1} ref={focusResult}>{waText ? <WhatsAppDone text={waText} heading="One last tap" link={whatsappLink(waText)} /> : applicationStatus}</div> : <motion.form ref={attachForm} id="host-application" className="host-form creator-application host-wizard" tabIndex={-1} aria-labelledby="host-application-title" onSubmit={submit} noValidate>
                <div className="host-wizard-top"><span className="eyebrow">IRL Host application</span><Link className="host-wizard-time" href="/safety/#contact">Need help?</Link></div>
                <div className="host-wizard-progress">
                  <div><b>Step {step + 1} of {QUESTIONS.length}</b></div>
                  <progress aria-label="Application form progress" value={step} max={QUESTIONS.length} />
                </div>
                <div className="host-wizard-question" key={question.key}>
                  <h2 id="host-application-title" ref={questionRef} tabIndex={-1}>{question.title}</h2>
                  <p id="h-question-hint" className="muted">{question.key === "phone" && phoneLocked ? "Your verified number. Change it from your profile." : question.hint}</p>
                  <div className="field">
                    {question.key === "name" && <><label htmlFor="h-name">Full name <span aria-hidden="true">*</span></label><input id="h-name" autoComplete="name" maxLength={80} placeholder="Enter your full name" value={f.name} onChange={set("name")} required aria-invalid={bad === "name" || undefined} aria-describedby={bad === "name" ? "h-question-hint h-err" : "h-question-hint"} /></>}
                    {question.key === "city" && <><label htmlFor="h-city">City <span aria-hidden="true">*</span></label><select id="h-city" value={f.city} required aria-invalid={bad === "city" || undefined} aria-describedby={bad === "city" ? "h-question-hint h-err" : "h-question-hint"} onChange={(e) => { setCityTouched(true); set("city")(e); }}><option value="" disabled>Select your city</option>{liveCities.map((c) => { const summary = cityEventSummary(c.slug); return <option key={c.slug} value={c.slug}>{c.name}{summary ? `, ${summary}` : ""}</option>; })}</select></>}
                    {question.key === "phone" && <><label htmlFor="h-phone">Mobile number <span aria-hidden="true">*</span></label><div className="host-phone"><span>+91</span><input id="h-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={17} placeholder="98765 43210" value={f.phone} onChange={set("phone")} required readOnly={phoneLocked} aria-invalid={bad === "phone" || undefined} aria-describedby={bad === "phone" ? "h-question-hint h-err" : "h-question-hint"} /></div></>}
                    {question.key === "email" && <><label htmlFor="h-email">Email <small className="muted">(optional)</small></label><input id="h-email" type="email" autoComplete="email" maxLength={120} placeholder="you@example.com" value={f.email} onChange={set("email")} aria-invalid={bad === "email" || undefined} aria-describedby={bad === "email" ? "h-question-hint h-err" : "h-question-hint"} /></>}
                    {question.key === "instagram" && <><label htmlFor="h-insta">Instagram username <small className="muted">(optional)</small></label><div className="host-phone"><span>@</span><input id="h-insta" autoCapitalize="none" maxLength={60} placeholder="yourname" value={f.instagram} onChange={set("instagram")} aria-invalid={bad === "instagram" || undefined} aria-describedby={bad === "instagram" ? "h-question-hint h-err" : "h-question-hint"} /></div></>}
                    {question.key === "reason" && <><label htmlFor="h-why">Your reason <small className="muted">(optional)</small></label><textarea id="h-why" aria-describedby="h-question-hint" rows={4} maxLength={500} placeholder="I'd love to host..." value={f.reason} onChange={set("reason")} /><small className="muted host-wizard-count">{f.reason.length}/500</small></>}
                  </div>
                  {err && <p id="h-err" className="form-msg err" role="alert">{err}</p>}
                </div>
                <div className="host-wizard-actions">
                  <button className="btn btn-white" type="button" disabled={busy || step === 0} onClick={() => go(step - 1)}>← Back</button>
                  <button className="btn btn-sun" type="submit" disabled={busy}>{busy ? "Sending…" : last ? "Submit application →" : "Continue →"}</button>
                </div>
                {question.optional && !last && <button className="host-wizard-skip linkish" type="button" disabled={busy} onClick={() => { setF(x => ({ ...x, [question.key]: "" })); go(step + 1); }}>Skip for now</button>}
                {last && <p className="fine">Your reason is optional. You can submit without adding one.</p>}
                {auth.enabled && <p className="fine">{auth.session ? <>Your details are saved to <Link href="/profile/">your profile</Link> when you submit.</> : "You'll log in first to complete your application."}</p>}
              </motion.form>}

              <section className="creator-how" id="creator-how" aria-labelledby="creator-how-title">
                <div className="creator-section-heading"><h2 id="creator-how-title">How to become a host</h2></div>
                <ol className="creator-timeline">
                  <li><span>1</span><div><b>Apply</b><small>Share your name, city and mobile number. Email, Instagram and your reason are optional.</small></div></li>
                  <li><span>2</span><div><b>Verification call</b><small>Talk with the Minglos team about hosting.</small></div></li>
                  <li><span>3</span><div><b>Host approval</b><small>Once a Minglos admin approves you, your Host Desk opens.</small></div></li>
                </ol>
              </section>

              {(upcomingRealCount > 0 || (hostCount.loaded && hostCount.data > 0)) && <section className="creator-live-stats" aria-label="Minglos in your city">
                {upcomingRealCount > 0 && <div><b>{upcomingRealCount}</b><span>upcoming plans in {cityName}</span></div>}
                {hostCount.loaded && hostCount.data > 0 && <div><b>{hostCount.data}</b><span>active Minglos hosts in {cityName}</span></div>}
              </section>}


              <section className="creator-section creator-benefits" aria-labelledby="creator-benefits-title">
                <div className="creator-section-heading"><span className="eyebrow">You bring the idea</span><h2 id="creator-benefits-title">We help make it happen.</h2><p>Keep your own style. Minglos gives your plan a place to live and a clear way for guests to join.</p></div>
                <div className="creator-benefit-grid">
                  <article><h3>Your format, your energy</h3><p>Make it a dinner, a walk, a game night or something that feels like you.</p></article>
                  <article><h3>A page people can join</h3><p>Share the plan, timings, location and seat details in one clear place.</p></article>
                  <article><h3>Help from the team</h3><p>We’ll review your idea, help you get ready and stay in touch as you host.</p></article>
                </div>
              </section>

              {realPlans.length > 0 && <section className="creator-section creator-plans" aria-labelledby="creator-plans-title">
                <div className="creator-section-heading"><span className="eyebrow">Made for meeting in real life</span><h2 id="creator-plans-title">A few ways to bring people together.</h2><p>Recent plans listed in {cityName}. Your first one can be completely your own.</p></div>
                <div className="creator-plan-grid">{realPlans.map((plan) => <Link href={`/event/?id=${encodeURIComponent(plan.id)}`} className="creator-plan-card" key={plan.id}>
                  <img src={plan.image!} {...responsiveImage(plan.image!, "(max-width: 600px) 44vw, 280px")} decoding="async" alt="" loading="lazy" /><span>{plan.cat}</span><b>{plan.title}</b><small>{plan.area}{plan.time ? ` · ${plan.time}` : ""}</small>
                </Link>)}</div>
              </section>}

{realReviews.length > 0 && <section className="creator-section creator-reviews" aria-labelledby="creator-reviews-title">
                <div className="creator-section-heading"><span className="eyebrow">Guest notes</span><h2 id="creator-reviews-title">The little moments stay with people.</h2><p>Real feedback from guests at Minglos plans.</p></div>
                <div className="creator-review-grid">{realReviews.map((review, i) => <figure key={`${review.plan_ref}-${review.created_at}-${i}`}><span aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(Math.max(0, Math.min(5, review.rating)))}</span><blockquote>“{review.comment}”</blockquote><figcaption>{review.first_name}{review.event_title ? ` · ${review.event_title}` : " · Minglos guest"}</figcaption></figure>)}</div>
              </section>}

              <section className="creator-section creator-faq" aria-labelledby="creator-faq-title">
                <div className="creator-section-heading"><h2 id="creator-faq-title">Host FAQs</h2></div>
                <details className="host-apply-faq"><summary>Do I need an event idea already?</summary><p>No. Share what you enjoy doing and the kind of people you’d like to bring together. We can shape the first plan with you.</p></details>
                <details className="host-apply-faq"><summary>What happens after I apply?</summary><p>The Minglos team reviews your application and contacts you for a quick conversation and verification.</p></details>
                <details className="host-apply-faq"><summary>Can I host in my city?</summary><p>Choose any city currently available in the application form. If your city isn’t listed, contact the team and tell us where you’d like to host.</p></details>
              </section>
            </div>
          )}
      </AnimatePresence>
    </section>
  );
}

