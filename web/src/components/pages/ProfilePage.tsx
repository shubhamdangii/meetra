"use client";
import { MAX_ORIGINAL_MB, compressImage } from "@/lib/imageCompress";
import { PhotoCropper } from "../PhotoCropper";
import { ProfileMemberCard } from "../profile/ProfileMemberCard";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { usePhoneLayout } from "@/lib/usePhoneLayout";
import { useApp } from "../AppProvider";
import { CONTACT_PATH, useAuth, useWhatsAppCooldown } from "../AuthProvider";
import { burst } from "../fx";
import { XpCard } from "../xp";
import { InviteCard, Quests, useInvites, useQuestData } from "../Quests";
import { CONFIG } from "@/lib/config";
import { createClient } from "@supabase/supabase-js";
import { instagramUrl as instaUrl, linkedinUrl, adultDate, loginReturnPath, whatsappContact } from "@/lib/profile-validation";
import "../profile-account.css";
import { useHostIdentity } from "../host/useIsHost";
import { HOST_DASHBOARD, HOST_CREATE, ownHostProfileHref } from "@/lib/hostNavigation";
import "../host/host-navigation.css";
import { TribeSettings, SavedAlertPreference } from "../CommunityDiscovery";
import { FamiliarFacesSettings } from "../FamiliarFaces";
import { MinglosJourney } from "../profile/MinglosJourney";
import { DeviceNotificationSetting } from "../Notifications";
import { BookingWhatsAppSettings } from "../profile/BookingWhatsAppSettings";

type Form = {
  displayName: string; city: string; occupation: string; bio: string; fullName: string; dob: string; gender: string;
  phone: string; email: string; instagram: string; linkedin: string; heard: string; rules: boolean;
};
const EMPTY: Form = { displayName: "", city: "", occupation: "", bio: "", fullName: "", dob: "", gender: "", phone: "", email: "", instagram: "", linkedin: "", heard: "", rules: false };

// Priority score: 6 parts, exactly 100. Keep in sync with private.refresh_profile_status.
const BIO_MIN = 15;
const bioLength = (value: string) => Array.from(value.trim()).length;
function scoreParts(f: Form, avatar: string | null, emailVerified: boolean, words: boolean, prompt: boolean): [string, number, boolean][] {
  const bio = bioLength(f.bio);
  return [
    ["photo", 20, !!avatar], ["bio (15+ characters)", 25, bio >= BIO_MIN],
    ["house rules", 15, f.rules], ["email verified", 15, emailVerified],
    ["three words", 10, words], ["prompt answer", 15, prompt],
  ];
}

const HOUSE_RULES = [
  "I'll be kind and include everyone at the table.",
  "I'll be on time, or tell my host if I'm running late.",
  "No pushy dating, selling or recruiting at plans.",
  "I'll respect privacy: no photos or numbers shared without a yes.",
  "If something feels off, I'll tell my host or the team.",
  "The details in my profile are true.",
];

function PhoneDisclosure({phone, id, className, label, children}: {phone: boolean; id?: string; className: string; label: string; children: ReactNode}) {
  return phone ? <details id={id} className={className}><summary>{label}</summary>{children}</details> : <>{children}</>;
}

export default function ProfilePage() {
  const auth = useAuth();
  return <ProfileForm key={auth.session?.user.id ?? "guest"} />;
}

function ProfileForm() {
  const auth = useAuth();
  const host = useHostIdentity();
  const hostHref = host ? ownHostProfileHref(host) : null;
  const { toast, city, cities } = useApp();
  const router = useRouter();
  const phone = usePhoneLayout();
  const [f, setF] = useState<Form>(EMPTY);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [photoMsg, setPhotoMsg] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [emailVerifyMsg, setEmailVerifyMsg] = useState("");
  const [emailVerifyBusy, setEmailVerifyBusy] = useState(false);
  const emailSent = useRef(0);
  const [link, setLink] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const verifyLock = useRef(false);
  const { wait: verifyWait, canSend: canVerifySend, startCooldown: startVerifyCooldown } = useWhatsAppCooldown();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string>("");   // snapshot of the form as last loaded/saved
  const me = auth.me;
  const saveLock = useRef(false);
  const uploadLock = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);
  const latestForm = useRef(f); latestForm.current = f;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!auth.enabled || !auth.ready) return;
    if (!auth.session) { if (auth.loggingOut) return; auth.rememberNext(loginReturnPath(window.location, process.env.NEXT_PUBLIC_BASE_PATH, "/profile/")); router.replace("/login/"); return; }
    if (!me || !auth.client || loaded) return;
    let cancelled = false;
    (async () => {
      try {
      const [u, p] = await Promise.all([
        auth.client!.from("users").select("display_name,avatar_url,bio,city_slug,occupation").eq("id", me.id).single(),
        auth.client!.from("user_private").select("full_name,date_of_birth,gender,phone,email,instagram_url,linkedin_url,heard_from,accepted_rules_at").eq("user_id", me.id).single(),
      ]);
      if (cancelled) return;
      if (u.error || p.error) { setMsg({ text: "Couldn't load your profile: " + (u.error || p.error)!.message, ok: false }); return; }
      const U: any = u.data, P: any = p.data;
      setAvatar(U.avatar_url); setAcceptedAt(P.accepted_rules_at);
      const loadedForm: Form = {
        displayName: U.display_name === "New member" ? "" : U.display_name, city: U.city_slug || (city !== "all" ? city : ""), occupation: U.occupation || "", bio: U.bio || "",
        fullName: P.full_name || "", dob: P.date_of_birth || "", gender: P.gender || "", phone: whatsappContact(P.phone)?.slice(3) ?? (P.phone || ""), email: P.email || "",
        instagram: P.instagram_url ? "@" + P.instagram_url.split("/").filter(Boolean).pop() : "", linkedin: P.linkedin_url || "", heard: P.heard_from || "", rules: !!P.accepted_rules_at,
      };
      setF(loadedForm); setSaved(JSON.stringify(loadedForm));
      setLoaded(true);
      } catch { if (!cancelled) setMsg({ text: "Couldn’t load your profile. Check your connection and retry.", ok: false }); }
    })();
    return () => { cancelled = true; };
  }, [auth.enabled, auth.ready, auth.session, me, auth.client, auth.loggingOut, loaded, city, router]);
  // The profile is rendered only after the account data loads. Native anchor scrolling
  // may have already run before the target exists (including after login).
  useEffect(() => {
    if (!loaded || !auth.session) return;
    const scroll = () => {
      const target = window.location.hash.slice(1);
      if (target === "my-tribe" || target === "phone-card") document.getElementById(target)?.scrollIntoView({ block: "start" });
    };
    const frame = requestAnimationFrame(scroll);
    window.addEventListener("hashchange", scroll);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", scroll); };
  }, [loaded, auth.session?.user.id]);
  // warn before leaving with unsaved changes
  const dirty = loaded && JSON.stringify(f) !== saved;
  useEffect(() => {
    if (!dirty && !uploading) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    const leave = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element)?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, location.href);
      if (destination.origin === location.origin && destination.pathname === location.pathname && destination.search === location.search) return;
      if (!window.confirm(uploading ? "Your photo is still uploading. Leave this page?" : "You have unsaved changes. Leave without saving?")) { event.preventDefault(); event.stopPropagation(); }
    };
    document.addEventListener("click", leave, true);
    return () => { window.removeEventListener("beforeunload", h); document.removeEventListener("click", leave, true); };
  }, [dirty, uploading]);

  // house rules: one tick per rule; all ticked = agreed (that's what's saved)
  const [ticks, setTicks] = useState<boolean[]>(() => HOUSE_RULES.map(() => false));
  useEffect(() => { if (loaded) setTicks(HOUSE_RULES.map(() => f.rules)); }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const tick = (i: number, on: boolean) => { const t = ticks.map((x, j) => (j === i ? on : x)); setTicks(t); set("rules", t.every(Boolean)); };
  const quest = useQuestData();
  const parts = scoreParts(f, avatar, !!me?.email_verified, (quest.data?.three_words?.length ?? 0) === 3, !!quest.data?.prompt_a?.trim());
  const score = parts.reduce((s, p) => s + (p[2] ? p[1] : 0), 0);
  const todo = parts.filter((p) => !p[2]).sort((a, b) => b[1] - a[1]);
  const maxDob = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 18); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; })();

  const [cropFile, setCropFile] = useState<File | null>(null);
  const invites = useInvites();
  // the three words and the prompt are saved by the quest cards (their own save); the database recomputes the score, so fetch it again
  const questKey = quest.data ? `${quest.data.three_words?.length ?? 0}|${quest.data.prompt_a ?? ""}` : "";
  const firstQuest = useRef(true);
  useEffect(() => { if (!questKey) return; if (firstQuest.current) { firstQuest.current = false; return; } void auth.refreshMe().catch(() => {}); }, [questKey]); // eslint-disable-line react-hooks/exhaustive-deps
  async function upload(file: File) {
    if (!auth.client || !auth.session || !me || uploadLock.current) return;
    uploadLock.current = true; setUploading(true); setPhotoMsg("Uploading…");
    let uploadedPath: string | null = null;
    try {
      const small = await compressImage(file, "avatar");
      if (!alive.current) return;
      const path = `${auth.session.user.id}/photo-${crypto.randomUUID()}.${small.ext}`;
      const bucket = auth.client.storage.from("avatars");
      const up = await bucket.upload(path, small.blob, { contentType: small.type, upsert: false });
      if (up.error) throw up.error;
      uploadedPath = path;
      if (!alive.current) { await bucket.remove([path]); return; }
      const url = bucket.getPublicUrl(path).data.publicUrl;
      const r = await auth.client.from("users").update({ avatar_url: url }).eq("id", me.id).select("id").single();
      if (r.error || !r.data) throw r.error || new Error("Photo was not linked to your profile.");
      uploadedPath = null;
      if (!alive.current) return;
      setAvatar(url); setPhotoMsg("Photo saved ✓"); toast("Photo saved ✓");
      void auth.refreshMe().catch(() => {});
    } catch (e) {
      if (uploadedPath) { try { await auth.client.storage.from("avatars").remove([uploadedPath]); } catch { /* clean up can be retried later */ } }
      if (alive.current) { setPhotoMsg("Couldn’t save your photo. Please retry."); toast("Couldn't upload the photo. Please retry."); }
    } finally { uploadLock.current = false; if (alive.current) setUploading(false); }
  }

  async function verifyEmail() {
    const value = f.email.trim().toLowerCase();
    if (!auth.client || !auth.session || me?.email_verified || emailVerifyBusy || saveLock.current || verifyLock.current) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(value)) { setEmailVerifyMsg("Enter a valid email address."); return; }
    if (Date.now() - emailSent.current < 60000) { setEmailVerifyMsg("Please wait a minute before resending."); return; }
    setEmailVerifyBusy(true); setEmailVerifyMsg(""); emailSent.current = Date.now();
    try {
      const { error } = await auth.client.auth.updateUser({ email: value }, { emailRedirectTo: CONFIG.siteUrl + "/profile/" });
      if (error) throw error;
      setEmailVerifyMsg("Check your inbox and spam folder. Open the confirmation link to verify your email.");
    } catch { setEmailVerifyMsg("Could not send the verification email. Check the address and retry later."); }
    finally { if (alive.current) setEmailVerifyBusy(false); }
  }
  async function verifyWhatsApp() {
    const number = link ?? whatsappContact(f.phone);
    if (!number) return setVerifyMsg("Enter a valid 10-digit Indian WhatsApp number.");
    if (!auth.client || !auth.session || me?.phone_verified || saveLock.current || verifyLock.current || !canVerifySend()) return;
    verifyLock.current = true; setVerifyBusy(true); setVerifyMsg(""); setOtp("");
    startVerifyCooldown();
    try {
      // Never create another account, or mark a number verified from client-side profile data.
      const { error } = await auth.client.auth.updateUser({ phone: number });
      if (error) { setVerifyMsg("Couldn't send a code. This number may already be linked, or verification is temporarily unavailable."); return; }
      startVerifyCooldown();
      setLink(number); setVerifyMsg("Check WhatsApp for your verification code.");
    } catch { setVerifyMsg("Couldn't send a code. Please check your connection."); }
    finally { verifyLock.current = false; if (alive.current) setVerifyBusy(false); }
  }
  async function confirmWhatsApp() {
    if (!auth.client || !auth.session || !link || saveLock.current || verifyLock.current) return;
    if (!/^\d{6}$/.test(otp)) return setVerifyMsg("Enter the 6-digit code from WhatsApp.");
    verifyLock.current = true; setVerifyBusy(true); setVerifyMsg("");
    try {
      const originalId = auth.session.user.id;
      // Auth-js stores verifyOtp sessions automatically. Verify in an isolated client
      // so a mismatched account can never replace the current signed-in session.
      const isolated = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: {
        persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
        storageKey: `renflair-phone-${crypto.randomUUID()}`,
      } });
      const { data, error } = await isolated.auth.verifyOtp({ phone: link, token: otp, type: "phone_change" });
      const current = await auth.client.auth.getSession();
      if (error || !data.user || !data.session || data.user.id !== originalId || data.session.user.id !== originalId || current.data.session?.user.id !== originalId || !alive.current) { setOtp(""); setVerifyMsg("That code is incorrect or expired. Try again or resend."); return; }
      const { error: sessionError } = await auth.client.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
      if (sessionError) throw sessionError;
      const refreshed = await auth.refreshMe();
      if (!refreshed?.phone_verified) throw new Error("Phone confirmation is not reflected in the profile yet.");
      const verifiedPhone = link.slice(3);
      set("phone", verifiedPhone); setSaved(old => { try { return JSON.stringify({ ...JSON.parse(old), phone: verifiedPhone }); } catch { return old; } });
      setOtp(""); setLink(null);
      setVerifyMsg("WhatsApp number verified ✓");
    } catch { setVerifyMsg("Couldn't confirm your number. Refresh your profile and retry if needed."); }
    finally { verifyLock.current = false; if (alive.current) setVerifyBusy(false); }
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (!auth.client || !me || saveLock.current || verifyLock.current || verifyBusy || link) return;
    const submitted = { ...f };
    const invalid = (field: string, text: string) => { setMsg({ text, ok: false }); const node = document.getElementById(field); const details = node?.closest("details"); if (details) details.open = true; node?.focus(); };
    const insta = instaUrl(f.instagram), li = linkedinUrl(f.linkedin);
    if (insta === undefined) return invalid("instagram", "That Instagram handle doesn’t look right. Use @yourhandle.");
    if (li === undefined) return invalid("linkedin", "Use your LinkedIn profile link, like linkedin.com/in/yourname.");
    if (f.dob && !adultDate(f.dob)) return invalid("dob", "Enter a valid date of birth. You must be 18 or older to join.");
    if (f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f.email.trim())) return invalid("email", "Enter a valid email address.");
    const phoneVal = whatsappContact(f.phone);
    if (f.phone && !phoneVal) return invalid("phone", "Enter 10 digits starting with 6, 7, 8 or 9.");
    saveLock.current = true; setSaving(true); setMsg({ text: "Saving…", ok: true });
    const pub = { display_name: f.displayName.trim() || "New member", city_slug: f.city || null, occupation: f.occupation.trim() || null, bio: f.bio.trim() || null };
    const pri: Record<string, unknown> = {
      full_name: f.fullName.trim() || null, date_of_birth: f.dob || null, gender: f.gender || null, instagram_url: insta, linkedin_url: li,
      heard_from: f.heard || null, accepted_rules_at: f.rules ? acceptedAt || new Date().toISOString() : null,
    };
    if (!me.phone_verified) pri.phone = phoneVal;                 // verified values are locked
    if (!me.email_verified) pri.email = f.email.trim().toLowerCase() || null;
    try {
    // Both rows are committed in one database transaction.
    const { error } = await auth.client.rpc("save_my_profile", { p_public: pub, p_private: pri });
    if (error) throw error;
    if (!alive.current) return;
    setAcceptedAt((pri.accepted_rules_at as string) ?? null); setSaved(JSON.stringify(submitted));
    const m = await auth.refreshMe().catch(() => null);
    if (!alive.current) return;
    setMsg({ text: `Saved ✓ Your priority score is ${m?.profile_score ?? score}/100.`, ok: true });
    toast(`Saved · score ${m?.profile_score ?? score}/100`);
    if ((m?.profile_score ?? score) >= 70) burst(window.innerWidth / 2, window.innerHeight / 2, ["⭐", "🎉", "✨", "💪"]);
    if (JSON.stringify(latestForm.current) === JSON.stringify(submitted)) { const next = auth.takeNext(""); if (next) router.push(next); }
    } catch (error) {
      setMsg({ text: "Couldn’t save your profile. " + (error instanceof Error ? error.message : "Please retry."), ok: false });
    } finally { saveLock.current = false; if (alive.current) setSaving(false); }
  }

  const field = (id: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, full = false) => (
    <div className={`field ${full ? "full" : ""}`}><label htmlFor={id}>{label}</label>
      <input id={id} value={f[id] as string} onChange={(e) => set(id, e.target.value as never)} {...props} /></div>
  );

  if (!loaded && auth.enabled) return <section className="wrap page-hero" aria-busy={!msg}>
    {(msg && !msg.ok) || (auth.ready && auth.session && !me) ? <div role="alert"><p>{msg?.text || "Couldn’t load your account. Check your connection and retry."}</p><button className="btn btn-white" onClick={() => location.reload()}>Retry</button></div>
    : <div data-page-pending="true" role="status" aria-label="Loading profile" className="mg-placeholder" style={{minHeight: "55vh"}}><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div>}
  </section>;
  const doneN = parts.filter((x) => x[2]).length;
  const cityName = f.city ? cities.find(c => c.slug === f.city)?.name ?? CONFIG.cities[f.city]?.name ?? f.city : "";
  const savedPhone = saved ? (JSON.parse(saved) as Form).phone : "";
  const needsWhatsApp = !!auth.session && loaded && !whatsappContact(savedPhone);
  return (
    <div className="wrap profile-wrap pf pf-premium" data-ui-polish="profile">
      <div className="pf-page-title"><h1>My profile</h1><p className="muted">Make it easier for people to get to know you.</p></div>
      {hostHref && <section className="pf-host-shortcut" aria-label="Host workspace">
        <div><span className="acct-host-label">✓ Verified Host</span><h2>Your Host Dashboard</h2><p>Manage your events and public host profile separately from your personal account.</p></div>
        <div className="pf-host-actions"><Link className="btn btn-sun btn-sm" href={HOST_DASHBOARD}>Host Dashboard →</Link><Link className="btn btn-white btn-sm" href={hostHref}>My Host Profile</Link><Link className="btn btn-white btn-sm" href={HOST_CREATE}>Create an Event</Link></div>
      </section>}
      {/* top: photo, name, edit. Tap the photo to change it */}
      <section className="pf-top">
        <button className="pf-av" id="profile-photo" type="button" aria-label="Change profile photo" disabled={uploading} onClick={() => photoInput.current?.click()}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {avatar ? <img src={avatar} alt="Your photo" /> : <span aria-hidden="true">🙂</span>}
          <i aria-hidden="true">📷</i>
        </button>
        <input ref={photoInput} id="photo" type="file" accept="image/*" hidden onChange={(e) => { const fl = e.target.files?.[0]; if (fl && !uploading) { if (!/^image\//.test(fl.type)) setPhotoMsg("Choose a JPG, PNG or WebP photo."); else if (fl.size > MAX_ORIGINAL_MB*1024*1024) setPhotoMsg(`Choose a photo under ${MAX_ORIGINAL_MB} MB.`); else { setPhotoMsg(""); setCropFile(fl); } } e.target.value = ""; }} />
        <PhotoCropper file={cropFile} onCancel={() => setCropFile(null)} onDone={(fl) => { setCropFile(null); upload(fl); }} />
        <div className="pf-who">
          <h2>{f.displayName.trim() || "Hi there"}</h2>
          <small>{[cityName, f.occupation.trim()].filter(Boolean).join(" · ") || "Add your city and what you do"}</small>
        </div>
        <a className="btn btn-white pf-edit" href="#profile-details" onClick={(e) => { e.preventDefault(); document.getElementById("profile-details")?.scrollIntoView({ block: "start" }); document.getElementById("displayName")?.focus({ preventScroll: true }); }}>Edit profile</a>
      </section>
      <nav className="profile-jump" aria-label="Profile sections">
        <a href="#pf-completion-title">Score</a>
        <a href="#phone-card">Contact</a>
        <a href="#profile-settings">Settings</a>
      </nav>
      {photoMsg && <p role="status" className={`form-msg ${photoMsg.includes("saved") ? "ok" : ""}`}>{photoMsg}</p>}
      {!auth.enabled && <div className="setup-note"><b>Preview only.</b> Login is off, so this form cannot be saved.</div>}

      {needsWhatsApp && <section className="pf-whatsapp-reminder" aria-labelledby="pf-whatsapp-title">
        <div><h2 id="pf-whatsapp-title">Add your WhatsApp number</h2><p>Add your number for future meetup updates and venue reminders. Your number stays private.</p></div>
        <a className="btn btn-sun btn-sm" href={CONTACT_PATH + "&from=profile"}>Add number</a>
      </section>}

      <PhoneDisclosure phone={phone} className="pf-optional-showcase" label="My Minglos ID & journey"><ProfileMemberCard avatar={avatar} displayName={f.displayName.trim()} city={cityName} occupation={f.occupation.trim()}
        bio={f.bio.trim()} words={quest.data?.three_words ?? []} />

      <MinglosJourney /></PhoneDisclosure>

      <section className="pf-completion" aria-labelledby="pf-completion-title">
        <div className="pf-completion-head"><div><h2 id="pf-completion-title">Priority score</h2><p className="muted">A fuller profile helps you get seats at popular plans.</p></div><div className="ps-num" aria-label={`Priority score ${score} of 100`}><b>{score}</b><small>/100</small></div></div>
        <progress value={score} max={100} aria-label="Priority score progress" />
        <details className="pf-score" open={!phone && score < 100}>
        <summary><b>{doneN} of {parts.length} done</b><span>{score >= 100 ? "Top priority ✓" : `${100 - score} points left`}</span></summary>
        <ul className="ps-checks" aria-label="Ways to raise your score">
          {[...todo, ...parts.filter((x) => x[2])].map(([l, w, ok]) => (
            <li key={l} className={ok ? "ok" : ""}><i aria-hidden="true">{ok ? "✓" : ""}</i><span><span>{l[0].toUpperCase() + l.slice(1)}</span>{!ok && l === "email verified" && <small className="muted"> · via sign-in</small>}{!ok && l !== "email verified" && <a className="pf-task-link" href={l === "photo" ? "#profile-photo" : l.startsWith("bio") ? "#bio" : l === "house rules" ? "#profile-rules" : "#profile-personality"} onClick={() => { if (l.startsWith("bio")) { const d = document.getElementById("profile-public-optional") as HTMLDetailsElement | null; if (d) d.open = true; } if (l === "three words" || l === "prompt answer") { const d = document.getElementById("profile-personality") as HTMLDetailsElement | null; if (d) d.open = true; } }} aria-label={`Complete ${l}`}> · Go</a>}</span><b>+{w}</b></li>
          ))}
        </ul>
        </details>
      </section>

      <form onSubmit={save} noValidate id="profile-details">
        <div className="pcard">
          <h2>About you</h2><p className="muted">Visible to other guests.</p>
          <div className="pgrid">
            {field("displayName", "First name", { maxLength: 60, autoComplete: "given-name" })}
            <div className="field"><label htmlFor="city">City</label>
              <select id="city" value={f.city} onChange={(e) => set("city", e.target.value)}>
                <option value="">Choose…</option>{f.city && !cities.some(c => c.is_live && c.slug === f.city) && <option value={f.city}>{cityName} (current city)</option>}{cities.filter((c) => c.is_live).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select></div>
            <PhoneDisclosure phone={phone} className="pf-public-optional full" id="profile-public-optional" label="Bio & occupation (optional)"><div className="pgrid pf-public-fields">{field("occupation", "What do you do?", { maxLength: 80, placeholder: "e.g. Designer, CA student, Café owner" }, true)}
            <div className="field full"><label htmlFor="bio">About you </label>
              <textarea id="bio" aria-describedby="bio-help" rows={3} maxLength={500} placeholder="Tell us a little about yourself…" value={f.bio} onChange={(e) => set("bio", e.target.value)} />{!f.bio.trim() && <p className="muted">Try sharing what you enjoy doing on weekends or what you could talk about for hours.</p>}<div className="pf-bio-help" id="bio-help"><span className={bioLength(f.bio) >= BIO_MIN ? "pf-earned" : ""}>{bioLength(f.bio) >= BIO_MIN ? "✓ 25 profile points earned" : `${BIO_MIN - bioLength(f.bio)} more ${BIO_MIN - bioLength(f.bio) === 1 ? "character" : "characters"} for 25 points`}</span><span>{bioLength(f.bio)}/500</span></div></div></div></PhoneDisclosure>
          </div>
        </div>

        <div className="pcard" id="phone-card">
          <h2>Contact details</h2><p className="muted">Private · only your host and the {CONFIG.brand} team can see this.</p>
          <div className="pgrid">
            <div className="field"><label htmlFor="phone">WhatsApp number {CONFIG.mobileVerification ? <span className={`vtag ${me?.phone_verified ? "yes" : "no"}`}>{me?.phone_verified ? "✓ verified" : "not verified"}</span> : <span className="hint">Required for bookings</span>}</label>
              <div className="phone-row"><span>+91</span><input id="phone" type="tel" inputMode="tel" maxLength={20} autoComplete="tel-national" readOnly={!!me?.phone_verified || !!link || verifyBusy} value={f.phone} onChange={(e) => set("phone", whatsappContact(e.target.value)?.slice(3) ?? e.target.value)} /></div>
              {auth.enabled && !me?.phone_verified && CONFIG.mobileVerification && !link && <button className="btn btn-white btn-sm" type="button" disabled={saving || verifyBusy || verifyWait > 0} onClick={verifyWhatsApp} style={{ marginTop: 8 }}>{verifyBusy ? "Sending…" : verifyWait > 0 ? `Try again in ${verifyWait}s` : "Send WhatsApp OTP"}</button>}</div>
            <div className="field"><label htmlFor="email">Email <span className={`vtag ${me?.email_verified ? "yes" : "no"}`}>{me?.email_verified ? "✓ verified" : "not verified"}</span></label>
              <input id="email" type="email" maxLength={200} autoComplete="email" readOnly={!!me?.email_verified} value={f.email} onChange={(e) => { set("email", e.target.value); setEmailVerifyMsg(""); }} />{auth.enabled && !me?.email_verified && <button className="btn btn-white btn-sm" type="button" disabled={saving || verifyBusy || emailVerifyBusy} onClick={verifyEmail}>{emailVerifyBusy ? "Sending…" : "Verify email"}</button>}{!me?.email_verified && <small className="hint">Verified email is required for booking, including WhatsApp sign-in.</small>}{emailVerifyMsg && <p role="status" className="form-msg">{emailVerifyMsg}</p>}</div>
            <AnimatePresence>
              {link && (
                <motion.div className="full" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                  <div className="field"><label htmlFor="profile-wa-otp">Verification code</label><input id="profile-wa-otp" className="wa-otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} placeholder="000000" disabled={verifyBusy} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
                  <button className="btn btn-ink btn-sm" type="button" disabled={verifyBusy} onClick={confirmWhatsApp}>Verify code</button>
                  <div className="login-wa-actions"><button className="linkish" type="button" disabled={saving || verifyBusy || verifyWait > 0} onClick={verifyWhatsApp}>{verifyWait > 0 ? `Resend in ${verifyWait}s` : "Resend code"}</button><button className="linkish" type="button" disabled={verifyBusy} onClick={() => { setLink(null); setOtp(""); setVerifyMsg(""); }}>Cancel</button></div>
                </motion.div>
              )}
            </AnimatePresence>
            {verifyMsg && <p className="form-msg full" role="status">{verifyMsg}</p>}
          </div>
        </div>

        <details className="pcard pf-more">
          <summary><h2>More details</h2><span className="muted">🔒 Private · optional</span></summary>
          <div className="pgrid">
            {field("fullName", "Full name (as on your ID)", { maxLength: 100, autoComplete: "name" }, true)}
            <div className="field"><label htmlFor="dob">Date of birth <span className="hint">18+ only</span></label><input id="dob" type="date" min="1900-01-01" max={maxDob} value={f.dob} onChange={(e) => set("dob", e.target.value)} /></div>
            <div className="field"><label htmlFor="gender">Gender</label>
              <select id="gender" value={f.gender} onChange={(e) => set("gender", e.target.value)}>
                <option value="">Choose…</option><option value="woman">Woman</option><option value="man">Man</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option>
              </select></div>
            {field("instagram", "Instagram", { placeholder: "@yourhandle" })}
            {field("linkedin", "LinkedIn", { placeholder: "linkedin.com/in/yourname" })}
            <div className="field full"><label htmlFor="heard">How did you hear about us?</label>
              <select id="heard" value={f.heard} onChange={(e) => set("heard", e.target.value)}>
                <option value="">Choose…</option>{["Instagram", "A friend", "WhatsApp group", "Google", "At a café or venue", "Other"].map((o) => <option key={o}>{o}</option>)}
              </select></div>
          </div>
        </details>

        <label id="profile-rules" className={`pf-rules ${f.rules ? "on" : ""}`}>
          <input type="checkbox" checked={f.rules} onChange={(e) => { set("rules", e.target.checked); setTicks(HOUSE_RULES.map(() => e.target.checked)); }} />
          <span>I agree to the <Link href="/safety/">house rules</Link>: be kind, be on time, no pushy dating or selling, respect privacy.</span>
        </label>

        {(dirty || saving) && <div className="save-bar">
          <div><b>{dirty ? "Unsaved changes" : "All saved ✓"}</b><br /><small>Priority score {score}/100</small></div>
          <motion.button whileTap={{ scale: 0.94 }} className="btn btn-sun" type="submit" disabled={!auth.enabled || saving || verifyBusy || emailVerifyBusy || !!link || (loaded && !dirty)}>{saving ? "Saving…" : dirty || !loaded ? "Save" : "Saved ✓"}</motion.button>
        </div>}
        {msg && <p className={`form-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
      </form>

      {auth.session && loaded && (() => { const w = (quest.data?.three_words?.length ?? 0) === 3, pr = !!quest.data?.prompt_a?.trim(); return (
        <details className="pf-extra" id="profile-personality">
          <summary><b>Personality</b><span>{w && pr ? "Done ✓" : `+${(w ? 0 : 10) + (pr ? 0 : 15)} points`}</span></summary>
          <Quests q={quest} />
        </details>); })()}
      {auth.session && loaded && (
        <details className="pf-extra">
          <summary><b>Badges and invites</b><span className="muted">XP, levels, bring your friends</span></summary>
          <XpCard score={me?.profile_score ?? score} hasPhoto={!!avatar} bio={bioLength(f.bio)} phoneVerified={!!me?.phone_verified}
            words={(quest.data?.three_words?.length ?? 0) === 3} prompt={!!quest.data?.prompt_a?.trim()} friends={invites?.joined ?? 0} friendsCame={invites?.came ?? 0} />
          <div id="invite"><InviteCard inv={invites} /></div>
        </details>
      )}
      <h2 id="profile-settings" className="pf-settings-heading">Account settings</h2>
      <TribeSettings />
      {auth.session && <details className="pf-extra pf-preferences">
        <summary><b>Event and privacy preferences</b></summary>
        <FamiliarFacesSettings />
        <BookingWhatsAppSettings />
        <SavedAlertPreference />
      </details>}
      {auth.session && <section className="pf-extra notify-settings" aria-labelledby="notify-settings-title">
        <h2 id="notify-settings-title">Device notifications</h2>
        <DeviceNotificationSetting />
      </section>}

      {auth.enabled && <div style={{ marginTop: 24, textAlign: "center" }}><button className="linkish" type="button" disabled={auth.loggingOut} onClick={async () => { if (dirty && !window.confirm("You have unsaved changes. Log out without saving?")) return; setLogoutError(""); try { await auth.logout(); } catch { setLogoutError("Couldn’t log out. Check your connection and retry."); } }}>Log out</button></div>}
      {logoutError && <p className="form-msg err" role="alert">{logoutError}</p>}
    </div>
  );
}
