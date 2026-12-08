"use client";
// /host/: approved hosts get their Host desk; everyone else sees a short host application
// (name, city, mobile, optional email / Instagram / reason). No event details are asked for.
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { HostDesk, useMyHost } from "../host/HostDesk";
import { WhatsAppDone } from "../ui";
import { CONFIG } from "@/lib/config";
import { whatsappLink } from "@/lib/events";
import { useFeaturedReviews, useHostCount } from "@/lib/publicData";

type App = { id: number; city_slug: string; status: string; team_note: string | null; created_at: string };
const OPEN = ["applied", "shortlisted", "call_scheduled", "trial", "waitlisted"];
// one line under the confirmation for the later steps (Pending uses the confirmation text alone)
const STATUS_NOTE: Record<string, string> = {
  shortlisted: "You've been shortlisted. Expect our call soon.",
  call_scheduled: "Your verification call is booked. Check the note below for the time.",
  trial: "You're on a trial plan with a buddy host. Going live comes next.",
  waitlisted: "We have enough hosts in your city right now. You keep your place in line.",
};
// the progress tracker on the application (waiting list sits at the first step)
const STEPS: [string, string][] = [["applied", "Applied"], ["shortlisted", "Shortlisted"], ["call_scheduled", "Call"], ["trial", "Trial"], ["approved", "Approved"]];
const STATUS_LABEL: Record<string, string> = {
  applied: "Pending", shortlisted: "Shortlisted", call_scheduled: "Verification call booked", trial: "Trial plan", waitlisted: "On the waiting list", approved: "Approved",
};
const DRAFT_KEY = "mt-host-draft";
type Form = { name: string; city: string; phone: string; email: string; instagram: string; reason: string };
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
  if (auth.enabled && auth.session && host === undefined) return <div className="skeleton" style={{ minHeight: 320, marginBottom: 40 }} />;
  if (host === "error") return <HostLoadError label="host access" retry={() => setRev(r => r + 1)} />;
  if (host && host.status === "active") return <HostDesk host={host} />;
  if (host) return (
    <div className="wrap"><div className="setup-note" style={{ margin: "40px auto", maxWidth: 520 }}>
      <b>Your host access is paused.</b> The minglos team has switched your host profile off for now, so the Host desk is closed.
      Message the team on WhatsApp or at {CONFIG.email} if you think this is a mistake.</div></div>
  );
  return <HostApply key={auth.session?.user.id ?? "guest"} rev={rev} />;
}

function HostLoadError({ label, retry }: { label: string; retry: () => void }) {
  return <div className="wrap"><div className="setup-note" role="alert">
    <p>Couldn’t load your {label}.</p>
    <button type="button" className="btn btn-white btn-sm" onClick={retry}>Retry</button>
  </div></div>;
}

function HostApply({ rev }: { rev: number }) {
  const { city, toast, confirm, cities, weekCount, customLoaded, all, today } = useApp();
  const guestReviews = useFeaturedReviews(city);
  const hostCount = useHostCount(city);
  const liveCities = cities.filter((c) => c.is_live);
  const cityName = liveCities.find((c) => c.slug === city)?.name ?? "your city";
  const realPlans = all.filter((e) => e.key.startsWith("x") && e.city === city && !!e.image).slice(0, 3);
  const upcomingRealCount = all.filter((e) => e.key.startsWith("x") && e.city === city && e.date >= today).length;
  const realReviews = guestReviews.data.filter((r) => r.comment?.trim()).slice(0, 3);
  const auth = useAuth();
  const [f, setF] = useState<Form>({ name: "", city: "", phone: "", email: "", instagram: "", reason: "" });
  const [app, setApp] = useState<App | null | undefined>(undefined);   // undefined = loading
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [bad, setBad] = useState<keyof Form | "">("");   // the field the error is about (aria-invalid)
  const loaded = useRef({ name: "", email: "", instagram: "" });   // what the profile already had
  const fail = (field: keyof Form | "", msg: string) => { setBad(field); setErr(msg); };
  const [waText, setWaText] = useState<string | null>(null);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => { setErr(""); setBad(""); setF((x) => ({ ...x, [k]: e.target.value })); };
  const phoneLocked = !!auth.me?.phone_verified;   // a verified number stays as it is

  // city follows the one chosen in the header until the person picks one here
  const [cityTouched, setCityTouched] = useState(false);
  useEffect(() => { if (!cityTouched && CONFIG.cities[city]?.live) setF((x) => (x.city === city ? x : { ...x, city })); }, [city, cityTouched]);
  // a form typed before logging in comes back
  useEffect(() => { try { const d = sessionStorage.getItem(DRAFT_KEY); if (d) { const draft = JSON.parse(d) as Partial<Form>; if (draft.city) setCityTouched(true); setF((x) => ({ ...x, ...draft })); sessionStorage.removeItem(DRAFT_KEY); } } catch {} }, []);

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
        phone: x.phone || (pr.phone ? cleanPhone(pr.phone) : ""),
        email: x.email || pr.email || auth.session?.user.email || "",
        instagram: x.instagram || (pr.instagram_url ? cleanInsta(pr.instagram_url) : ""),
      }));
    } catch {
      if (n === seq.current) setLoadFailed(true);
    }
  }, [auth.client, auth.me, auth.ready, auth.session]);
  useEffect(() => { load(); }, [load, rev]);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const phone = cleanPhone(f.phone), insta = cleanInsta(f.instagram), email = f.email.trim();
    if (f.name.trim().length < 2) return fail("name", "Enter your full name.");
    if (!f.city) return fail("city", "Select your city.");
    if (!phoneLocked && !/^[6-9]\d{9}$/.test(phone)) return fail("phone", "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("email", "Check your email address, or leave it empty.");
    if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) return fail("instagram", "Instagram usernames use letters, numbers, dots and underscores only.");
    if (!auth.enabled) {
      const c = CONFIG.cities[f.city]?.name ?? f.city;
      setWaText(`Hi! I'd like to become a ${CONFIG.brand} host.\n\nName: ${f.name.trim()}\nCity: ${c}\nMobile: +91 ${phone}${email ? "\nEmail: " + email : ""}${insta ? "\nInstagram: @" + insta : ""}${f.reason.trim() ? "\nWhy: " + f.reason.trim() : ""}`);
      return;
    }
    if (!auth.session) { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(f)); } catch {} auth.requireLogin("/host/"); return; }
    if (!auth.client || !auth.me) return fail("", "Still loading your account. Try again in a second.");
    setBusy(true); setErr(""); setBad("");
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
    setBusy(false);
    if (error) return fail("", /one_open|duplicate|unique/i.test(error.message) ? "You already have an open application." : /already a (meetra|minglos) host/i.test(error.message) ? "You're already a host. Reload to open your Host Dashboard." : error.message);
    await load();
    window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { fail("", "Couldn’t submit your application. Please retry."); } finally { setBusy(false); }
  }

  async function withdraw() {
    if (!app || !auth.client) return;
    if (!(await confirm({ title: "Withdraw your host application?", body: "You can apply again later.", danger: true, ok: "Yes, withdraw", cancel: "Keep it" }))) return;
    const { error } = await auth.client.from("host_applications").update({ status: "withdrawn" }).eq("id", app.id);
    if (error) return toast("Couldn't withdraw: " + error.message);
    toast("Application withdrawn"); load();
  }

  const open = !!app && OPEN.includes(app.status);
  if (loadFailed) return <HostLoadError label="host application" retry={() => void load()} />;
  const formerHost = app?.status === "approved";   // approved before, but the host profile was removed since
  return (
    <section className="host-apply">
      <AnimatePresence mode="wait">
        {waText ? <WhatsAppDone key="wa" text={waText} heading="One last tap" link={whatsappLink(waText)} />
          : app === undefined && auth.enabled && auth.session ? <div key="load" className="skeleton" style={{ minHeight: 420 }} />
          : formerHost ? (
            <motion.div key="former" className="host-done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <span className="host-status">Host access off</span>
              <h1>Your host access is switched off</h1>
              <p>You were approved as a host before, but your host profile is not active now. Message the team on WhatsApp or at {CONFIG.email} to switch it back on.</p>
            </motion.div>
          ) : open ? (
            <motion.div key="done" className="host-done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
              <span className={`host-status s-${app!.status}`}>{STATUS_LABEL[app!.status] ?? app!.status}</span>
              <ol className="host-track" aria-label="Application progress">
                {STEPS.map(([s, l], i) => { const cur = Math.max(0, STEPS.findIndex(([x]) => x === app!.status)); return (
                  <li key={s} className={i < cur ? "done" : i === cur ? "now" : ""} aria-current={i === cur ? "step" : undefined}>
                    <span className="dot">{i < cur ? "✓" : i + 1}</span><span className="lbl">{l}</span>
                  </li>); })}
              </ol>
              <h1>You&apos;re one step closer to becoming a Minglos Host!&nbsp;🎉</h1>
              <p>Our team will contact you for a quick conversation and verification. Once approved, you&apos;ll be able to create and host your own experiences.</p>
              {STATUS_NOTE[app!.status] && <p className="host-step-note">{STATUS_NOTE[app!.status]}</p>}
              <small className="muted">Applied for {CONFIG.cities[app!.city_slug]?.name ?? app!.city_slug} on {new Date(app!.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</small>
              {app!.team_note && <div className="team-note"><b>Note from the team:</b> {app!.team_note}</div>}
              <button className="linkish" type="button" onClick={withdraw}>Withdraw application</button>
            </motion.div>
          ) : (
            <div key="form" className="creator-page">
              <section className="creator-hero" aria-labelledby="host-apply-title">
                <div className="creator-hero-copy">
                  <span className="eyebrow">Create with Minglos · {cityName}</span>
                  <h1 id="host-apply-title">Your thing.<br /><span className="serif">A room of strangers.</span></h1>
                  <p>{app?.status === "rejected" ? "You’re welcome to apply again. Tell us what you’d love to bring to your city." : "Turn the thing you love into a plan people can join. We’ll help you shape it, share it and host it."}</p>
                  <div className="creator-actions"><a className="btn btn-sun" href="#host-application">Become an IRL creator <span aria-hidden="true">↗</span></a><a className="creator-secondary" href="#creator-how">See how it works</a></div>
                  <div className="creator-tags" aria-label="Ideas you could host"><span>Dinners</span><span>Game nights</span><span>City walks</span><span>Workshops</span></div>
                </div>
                <div className="creator-hero-visual" aria-label="Minglos plans in your city">
                  {realPlans.length ? <>
                    {realPlans.map((plan, i) => <figure className={`creator-photo creator-photo-${i + 1}`} key={plan.id}>
                      <img src={plan.image!} alt={plan.title} loading={i === 0 ? "eager" : "lazy"} />
                      <figcaption>{plan.title}</figcaption>
                    </figure>)}
                  </> : <div className="creator-visual-note"><span aria-hidden="true">✳</span><b>Good plans start with one idea.</b><small>Bring your people together in {cityName}.</small></div>}
                </div>
              </section>

              {(upcomingRealCount > 0 || (hostCount.loaded && hostCount.data > 0)) && <section className="creator-live-stats" aria-label="Minglos in your city">
                {upcomingRealCount > 0 && <div><b>{upcomingRealCount}</b><span>upcoming plans in {cityName}</span></div>}
                {hostCount.loaded && hostCount.data > 0 && <div><b>{hostCount.data}</b><span>active Minglos hosts in {cityName}</span></div>}
              </section>}

              <section className="creator-intro-strip"><span className="creator-spark" aria-hidden="true">✳</span><p>Run your format. We’ll help with the plan details, seat requests and the little things that make a first hello feel easy.</p></section>

              <section className="creator-section creator-benefits" aria-labelledby="creator-benefits-title">
                <div className="creator-section-heading"><span className="eyebrow">You bring the idea</span><h2 id="creator-benefits-title">We help make it happen.</h2><p>Keep your own style. Minglos gives your plan a place to live and a clear way for guests to join.</p></div>
                <div className="creator-benefit-grid">
                  <article><span>01</span><h3>Your format, your energy</h3><p>Make it a dinner, a walk, a game night or something that feels like you.</p></article>
                  <article><span>02</span><h3>A page people can join</h3><p>Share the plan, timings, location and seat details in one clear place.</p></article>
                  <article><span>03</span><h3>Help from the team</h3><p>We’ll review your idea, help you get ready and stay in touch as you host.</p></article>
                </div>
              </section>

              {realPlans.length > 0 && <section className="creator-section creator-plans" aria-labelledby="creator-plans-title">
                <div className="creator-section-heading"><span className="eyebrow">Made for meeting in real life</span><h2 id="creator-plans-title">A few ways to bring people together.</h2><p>Recent plans listed in {cityName}. Your first one can be completely your own.</p></div>
                <div className="creator-plan-grid">{realPlans.map((plan) => <Link href={`/event/?id=${encodeURIComponent(plan.id)}`} className="creator-plan-card" key={plan.id}>
                  <img src={plan.image!} alt="" loading="lazy" /><span>{plan.cat}</span><b>{plan.title}</b><small>{plan.area}{plan.time ? ` · ${plan.time}` : ""}</small>
                </Link>)}</div>
              </section>}

              <section className="creator-how" id="creator-how" aria-labelledby="creator-how-title">
                <div className="creator-section-heading"><span className="eyebrow">From idea to IRL</span><h2 id="creator-how-title">Five steps. About a week.</h2><p>We’ll keep you in the loop at each step.</p></div>
                <ol className="creator-timeline">
                  <li><span>1</span><div><b>Apply</b><small>Tell us a little about you and your idea.</small></div></li>
                  <li><span>2</span><div><b>Meet the team</b><small>A quick conversation and verification.</small></div></li>
                  <li><span>3</span><div><b>Shape your plan</b><small>Set the format, timing and guest details.</small></div></li>
                  <li><span>4</span><div><b>Open the seats</b><small>Your plan is shared with people in your city.</small></div></li>
                  <li><span>5</span><div><b>Host your first one</b><small>Meet your guests and make it a good night.</small></div></li>
                </ol>
              </section>

              {realReviews.length > 0 && <section className="creator-section creator-reviews" aria-labelledby="creator-reviews-title">
                <div className="creator-section-heading"><span className="eyebrow">Guest notes</span><h2 id="creator-reviews-title">The little moments stay with people.</h2><p>Real feedback from guests at Minglos plans.</p></div>
                <div className="creator-review-grid">{realReviews.map((review, i) => <figure key={`${review.plan_ref}-${review.created_at}-${i}`}><span aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(Math.max(0, Math.min(5, review.rating)))}</span><blockquote>“{review.comment}”</blockquote><figcaption>{review.first_name}{review.event_title ? ` · ${review.event_title}` : " · Minglos guest"}</figcaption></figure>)}</div>
              </section>}

              <section className="creator-section creator-faq" aria-labelledby="creator-faq-title">
                <div className="creator-section-heading"><span className="eyebrow">A few quick answers</span><h2 id="creator-faq-title">Before you apply.</h2></div>
                <details className="host-apply-faq"><summary>Do I need an event idea already?</summary><p>No. Share what you enjoy doing and the kind of people you’d like to bring together. We can shape the first plan with you.</p></details>
                <details className="host-apply-faq"><summary>What happens after I apply?</summary><p>The Minglos team reviews your application and contacts you for a quick conversation and verification.</p></details>
                <details className="host-apply-faq"><summary>Can I host in my city?</summary><p>Choose any city currently available in the application form. If your city isn’t listed, contact the team and tell us where you’d like to host.</p></details>
              </section>

              <div className="creator-bottom-cta"><div><span className="eyebrow">Your city could use your idea</span><h2>Want to bring people together?</h2></div><a className="btn btn-sun" href="#host-application">Start your application <span aria-hidden="true">↗</span></a></div>

            <motion.form id="host-application" className="host-form creator-application" aria-labelledby="host-application-title" onSubmit={submit} noValidate>
              <div className="host-form-heading"><span className="eyebrow">Your application</span><h2 id="host-application-title">A few details, then we’ll talk.</h2><p className="muted">About two minutes. Fields marked * are required.</p></div>
              <div className="field"><label htmlFor="h-name">Full name <span aria-hidden="true">*</span></label><input id="h-name" autoComplete="name" maxLength={80} value={f.name} onChange={set("name")} required aria-invalid={bad === "name" || undefined} aria-describedby={bad === "name" ? "h-err" : undefined} /></div>
              <div className="field"><label htmlFor="h-city">City <span aria-hidden="true">*</span></label>
                <select id="h-city" value={f.city} required aria-invalid={bad === "city" || undefined} aria-describedby={bad === "city" ? "h-err" : undefined} onChange={(e) => { setCityTouched(true); set("city")(e); }}><option value="" disabled>Select your city</option>{liveCities.map((c) => <option key={c.slug} value={c.slug}>{c.name}{customLoaded ? `, ${weekCount(c.slug)} this week` : ""}</option>)}</select></div>
              <div className="field"><label htmlFor="h-phone">Mobile number <span aria-hidden="true">*</span></label>
                <div className="host-phone"><span>+91</span><input id="h-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={17} placeholder="98765 43210" value={f.phone} onChange={set("phone")} required readOnly={phoneLocked} aria-invalid={bad === "phone" || undefined} aria-describedby={bad === "phone" ? "h-err h-phone-hint" : "h-phone-hint"} /></div>
                <small id="h-phone-hint" className="muted">{phoneLocked ? "Your verified number. Change it from your profile." : "We'll call this number for a quick verification."}</small></div>
              <div className="field"><label htmlFor="h-email">Email <small className="muted">(optional)</small></label><input id="h-email" type="email" autoComplete="email" maxLength={120} value={f.email} onChange={set("email")} aria-invalid={bad === "email" || undefined} aria-describedby={bad === "email" ? "h-err" : undefined} /></div>
              <div className="field"><label htmlFor="h-insta">Instagram username <small className="muted">(optional)</small></label>
                <div className="host-phone"><span>@</span><input id="h-insta" autoCapitalize="none" maxLength={60} placeholder="yourname" value={f.instagram} onChange={set("instagram")} aria-invalid={bad === "instagram" || undefined} aria-describedby={bad === "instagram" ? "h-err" : undefined} /></div></div>
              <div className="field"><label htmlFor="h-why">Why do you want to become a Minglos Host? <small className="muted">(optional)</small></label>
                <textarea id="h-why" rows={3} maxLength={500} value={f.reason} onChange={set("reason")} /></div>
              {err && <p id="h-err" className="form-msg err" role="alert">{err}</p>}
              <button className="btn btn-sun btn-block" type="submit" disabled={busy}>{busy ? "Sending…" : "Apply to become an IRL creator →"}</button>
              {auth.enabled && <p className="fine">{auth.session ? <>Your details are saved to <Link href="/profile/">your profile</Link>.</> : "You'll log in with Google first. Already applied? Your status shows here once you log in."}</p>}
            </motion.form>
            </div>
          )}
      </AnimatePresence>
    </section>
  );
}
