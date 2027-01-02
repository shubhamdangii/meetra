"use client";
import { createClient } from "@supabase/supabase-js";
import { CONFIG } from "@/lib/config";
import { SplitWordmark } from "../ApprovedMinglosUi";
// /profile/?welcome=1: the short setup a member sees right after their first login. Name, photo, mobile and
// city (Instagram optional), a progress bar, then on to the page they wanted or Explore. "Skip for now" is
// always there; the full profile page stays at /profile/.
import { motion } from "framer-motion";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { CONTACT_PATH, accountContactComplete, contactComplete, skipSetup, useAuth, useWhatsAppCooldown } from "../AuthProvider";
import { PhotoCropper } from "../PhotoCropper";
import ProfilePage from "./ProfilePage";
import { compressImage } from "@/lib/imageCompress";
import { whatsappContact } from "@/lib/profile-validation";

/** /profile/ shows the full profile; /profile/?welcome=1 the short first-login setup. */
export function ProfileEntry() {
  const params = useSearchParams();
  if (params.get("contact") === "1") return <ContactDetails booking={params.get("booking") === "1"} returnProfile={params.get("from") === "profile"} />;
  return params.get("welcome") === "1" ? <WelcomeSetup /> : <ProfilePage />;
}

type F = { name: string; phone: string; city: string; insta: string };
const cleanPhone = (p: string) => p.replace(/[\s-]/g, "").replace(/^(\+91|0091|91(?=\d{10}$)|0)/, "");
const cleanInsta = (i: string) => i.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");

export function WelcomeSetup() {
  const auth = useAuth(); const router = useRouter();
  const { cities, toast, cityEventSummary, city: navCity } = useApp();
  const me = auth.me;
  const [f, setF] = useState<F>({ name: "", phone: "", city: "", insta: "" });
  const [avatar, setAvatar] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [photoMsg, setPhotoMsg] = useState("");
  const [err, setErr] = useState<{ field: keyof F | "photo" | ""; text: string } | null>(null);
  const [busy, setBusy] = useState(false); const saving = useRef(false);
  const live = cities.filter((c) => c.is_live);

  useEffect(() => {
    if (!auth.enabled || !auth.ready) return;
    if (!auth.session) { auth.rememberNext("/profile/?welcome=1"); router.replace("/login/"); return; }
    if (!auth.client || loaded) return;
    if (!me) { const t = setTimeout(() => setLoadFailed(true), 8000); return () => clearTimeout(t); }   // profile never arrived
    setLoadFailed(false);
    (async () => {
      const [{ data: u }, { data: p }] = await Promise.all([
        auth.client!.from("users").select("avatar_url,city_slug,display_name").eq("id", me.id).maybeSingle(),
        auth.client!.from("user_private").select("full_name,phone,instagram_url").eq("user_id", me.id).maybeSingle(),
      ]);
      const pub = (u ?? {}) as { avatar_url?: string | null; city_slug?: string | null; display_name?: string | null };
      const pri = (p ?? {}) as { full_name?: string | null; phone?: string | null; instagram_url?: string | null };
      const shown = pub.display_name && pub.display_name !== "New member" ? pub.display_name : "";
      setAvatar(pub.avatar_url ?? null);
      setF({ name: pri.full_name || shown || (auth.session?.user.user_metadata?.full_name as string | undefined) || "",
        phone: pri.phone ? cleanPhone(pri.phone) : "", city: pub.city_slug || (navCity && navCity !== "all" ? navCity : ""),
        insta: pri.instagram_url ? cleanInsta(pri.instagram_url) : "" });
      setLoaded(true);
    })();
  }, [auth.enabled, auth.ready, auth.session, auth.client, me, loaded, navCity]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof F) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setErr(null); setF((x) => ({ ...x, [k]: e.target.value })); };
  const phoneLocked = !!me?.phone_verified;
  const steps: [string, boolean][] = [
    ["Name", f.name.trim().length >= 2], ["Photo", !!avatar], ["Mobile", phoneLocked || /^[6-9]\d{9}$/.test(cleanPhone(f.phone))], ["City", !!f.city],
  ];
  const done = steps.filter((s) => s[1]).length;

  async function upload(file: File) {
    if (!auth.client || !auth.session || !me) return;
    setPhotoMsg("Uploading…");
    try {
      const small = await compressImage(file, "avatar");
      const path = `${auth.session.user.id}/photo-${Date.now()}.${small.ext}`;
      const up = await auth.client.storage.from("avatars").upload(path, small.blob, { contentType: small.type, upsert: true });
      if (up.error) throw up.error;
      const url = auth.client.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      const r = await auth.client.from("users").update({ avatar_url: url }).eq("id", me.id);
      if (r.error) throw r.error;
      setAvatar(url); setPhotoMsg("Photo saved ✓"); setErr(null); void auth.refreshMe();
    } catch { setPhotoMsg("Couldn't upload that photo. Try a smaller one."); }
  }

  const finish = () => router.replace(auth.takeNext("/events/"));

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (saving.current || !auth.client || !me) return;
    const name = f.name.trim().replace(/\s+/g, " "), phone = cleanPhone(f.phone), insta = cleanInsta(f.insta);
    if (name.length < 2) return setErr({ field: "name", text: "Enter your full name." });
    if (!avatar) return setErr({ field: "photo", text: "Add a photo so hosts and your group can recognise you." });
    if (!phoneLocked && !/^[6-9]\d{9}$/.test(phone)) return setErr({ field: "phone", text: "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9." });
    if (!f.city) return setErr({ field: "city", text: "Choose your city." });
    if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) return setErr({ field: "insta", text: "Instagram usernames use letters, numbers, dots and underscores only." });
    saving.current = true; setBusy(true); setErr(null);
    try {
      const pub: Record<string, unknown> = { city_slug: f.city };
      if (!me.display_name || me.display_name === "New member") pub.display_name = name.split(" ")[0].slice(0, 60);
      const pri: Record<string, unknown> = { full_name: name };
      if (insta) pri.instagram_url = `https://instagram.com/${insta}`;
      if (!phoneLocked) pri.phone = "+91" + phone;
      const r1 = await auth.client.from("users").update(pub).eq("id", me.id);
      if (r1.error) throw r1.error;
      const r2 = await auth.client.from("user_private").update(pri).eq("user_id", me.id).select("user_id");
      if (r2.error) throw r2.error;
      if (!r2.data?.length) throw new Error("Your profile isn't ready yet. Reload the page and try again.");
      await auth.client.rpc("refresh_my_profile");
      const member = await auth.refreshMe();
      toast("Profile saved ✓ Welcome to Minglos!");
      if (!accountContactComplete(member)) { router.replace(CONTACT_PATH); return; }
      finish();
    } catch (e) {
      const m = (e as Error).message || "";
      setErr({ field: /phone/i.test(m) ? "phone" : "", text: /duplicate|unique/i.test(m) ? "This mobile number is already used by another account." : /phone/i.test(m) ? "Check your mobile number." : "Couldn't save. " + m });
    } finally { saving.current = false; setBusy(false); }
  }

  function skip() { if (me && !accountContactComplete(me)) { router.replace(CONTACT_PATH); return; } if (me) skipSetup(me.id); finish(); }

  if (loadFailed && !loaded) return (
    <section className="wrap welcome"><div className="welcome-card" data-ui-polish="welcome">
      <h1>Couldn't load your profile</h1>
      <p className="welcome-sub">Check your internet connection and try again.</p>
      <button type="button" className="btn btn-ink btn-block" onClick={() => window.location.reload()}>Reload</button>
      <button type="button" className="linkish welcome-skip" onClick={() => router.replace("/events/")}>Go to Explore</button>
    </div></section>);
  if (!auth.ready || !loaded) return <div className="wrap"><div className="brand-loading" role="status">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/brand/characters.webp?v=4`} alt="" width={64} height={64} /><span>Loading your profile…</span></div></div>;
  const bad = (k: keyof F | "photo") => err?.field === k || undefined;
  return (
    <section className="wrap welcome">
      <motion.form className="welcome-card" data-ui-polish="welcome" onSubmit={save} noValidate initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
        <div className="welcome-brand"><SplitWordmark animated={false} /></div>
        <span className="eyebrow">Welcome to Minglos</span>
        <h1>Complete your profile</h1>
        <p className="welcome-sub">Takes a minute. Hosts see this when you ask for a seat.</p>
        <div className="welcome-progress" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={done} aria-label={`${done} of 4 done`}>
          <div className="welcome-bar"><i style={{ width: `${(done / 4) * 100}%` }} /></div>
          <small>{done} of 4 done</small>
          <ol>{steps.map(([l, ok]) => <li key={l} className={ok ? "ok" : ""}>{ok ? "✓ " : ""}{l}</li>)}</ol>
        </div>

        <div className={`welcome-photo${bad("photo") ? " bad" : ""}`}>
          <label htmlFor="w-photo" className="welcome-avatar" aria-label={avatar ? "Change your photo" : "Add your photo"}>
            {avatar ? <img src={avatar} alt="Your photo" /> : <span aria-hidden="true">📷</span>}
          </label>
          <div><b>{avatar ? "Looking good!" : "Add a photo"}</b><small>{photoMsg || "A clear photo of your face works best."}</small>
            <label htmlFor="w-photo" className="btn btn-white btn-sm">{avatar ? "Change photo" : "Choose photo"}</label></div>
          <input id="w-photo" type="file" accept="image/*" hidden onChange={(e) => { const fl = e.target.files?.[0]; if (fl) setCropFile(fl); e.target.value = ""; }} />
        </div>
        <PhotoCropper file={cropFile} onCancel={() => setCropFile(null)} onDone={(fl) => { setCropFile(null); void upload(fl); }} />

        <div className="field"><label htmlFor="w-name">Full name</label>
          <input id="w-name" value={f.name} onChange={set("name")} autoComplete="name" maxLength={60} aria-invalid={bad("name")} placeholder="Your full name" /></div>
        <div className="field"><label htmlFor="w-phone">WhatsApp number</label>
          <div className="phone-row"><span>+91</span><input id="w-phone" inputMode="numeric" maxLength={17} autoComplete="tel-national" value={f.phone} readOnly={phoneLocked}
            onChange={set("phone")} aria-invalid={bad("phone")} placeholder="98765 43210" /></div>
          {phoneLocked && <small className="hint">Verified ✓</small>}</div>
        <div className="field"><label htmlFor="w-city">City</label>
          <select id="w-city" value={f.city} onChange={set("city")} aria-invalid={bad("city")}>
            <option value="" disabled>Choose your city</option>
            {live.map((c) => {
              const summary = cityEventSummary(c.slug);
              return <option key={c.slug} value={c.slug}>{c.name}{summary ? `, ${summary}` : ""}</option>;
            })}
          </select></div>
        <div className="field"><label htmlFor="w-insta">Instagram username <span className="hint">Optional</span></label>
          <input id="w-insta" value={f.insta} onChange={set("insta")} autoComplete="off" maxLength={60} aria-invalid={bad("insta")} placeholder="@yourhandle" /></div>

        {err && <p className="welcome-err" role="alert">{err.text}</p>}
        <button type="submit" className="btn btn-ink btn-block" disabled={busy || otpBusy || emailBusy}>{busy ? "Saving…" : "Save and continue"}</button>
        <button type="button" className="linkish welcome-skip" onClick={skip} disabled={busy}>Skip for now</button>
        <p className="welcome-fine">You can add more later in <Link href="/profile/">your full profile</Link>.</p>
      </motion.form>
    </section>
  );
}

/** A focused contact-only form. No photo, name or other profile fields are modified here. */
function ContactDetails({ booking, returnProfile }: { booking: boolean; returnProfile: boolean }) {
  const auth = useAuth(); const router = useRouter();
  const { toast } = useApp();
  const [phone, setPhone] = useState(""); const [email, setEmail] = useState("");
  const [loaded, setLoaded] = useState(false); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const saving = useRef(false);
  const [emailInfo, setEmailInfo] = useState(""); const [emailBusy, setEmailBusy] = useState(false);
  const emailSent = useRef(0);
  const [otpPhone,setOtpPhone]=useState<string|null>(null); const [otp,setOtp]=useState(""); const [otpBusy,setOtpBusy]=useState(false); const [otpInfo,setOtpInfo]=useState("");
  const otpLock=useRef(false); const { wait, canSend, startCooldown }=useWhatsAppCooldown();
  const uid = auth.me?.id;
  const phoneReadOnly = !!auth.me?.phone_verified && !!auth.me?.setup?.phone;
  useEffect(() => {
    if (!auth.ready) return;
    if (!auth.session) { auth.rememberNext(CONTACT_PATH); router.replace("/login/"); return; }
    if (!auth.client || !uid) { setError("Could not load your account. Reload and try again."); return; }
    let active = true;
    setLoaded(false); setError("");
    void auth.client.from("user_private").select("phone,email").eq("user_id", uid).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) { setError("Could not load your contact details. Reload and try again."); return; }
      setPhone(whatsappContact(data.phone)?.slice(3) ?? "");
      setEmail(data.email || auth.session?.user.email || ""); setLoaded(true);
    });
    return () => { active = false; };
  }, [auth.ready, auth.session?.user.id, auth.client, uid, router]); // eslint-disable-line react-hooks/exhaustive-deps
  async function sendPhoneCode() {
    const number=otpPhone ?? whatsappContact(phone);
    if(!number){setError("Enter a valid WhatsApp number.");return;}
    if(!CONFIG.mobileVerification || !auth.client || !auth.session || phoneReadOnly || otpLock.current || !canSend())return;
    otpLock.current=true;setOtpBusy(true);setOtpInfo("");setError("");startCooldown();
    try{
      const {error}=await auth.client.auth.updateUser({phone:number});
      if(error)throw error;
      setOtpPhone(number);setOtp("");setOtpInfo("Enter the six-digit code sent to WhatsApp.");
    }catch{setError("Could not send WhatsApp verification. Check the number and retry later.");}
    finally{otpLock.current=false;setOtpBusy(false);}
  }
  async function confirmPhoneCode(){
    if(!auth.session || !auth.client || !otpPhone || otpLock.current || !/^\d{6}$/.test(otp))return;
    otpLock.current=true;setOtpBusy(true);setError("");
    try{
      const uid=auth.session.user.id;
      const isolated=createClient(CONFIG.supabaseUrl,CONFIG.supabaseAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"contact-wa-"+crypto.randomUUID()}});
      const {data,error}=await isolated.auth.verifyOtp({phone:otpPhone,token:otp,type:"phone_change"});
      const current=await auth.client.auth.getSession();
      if(error || !data.user || !data.session || data.user.id!==uid || data.session.user.id!==uid || current.data.session?.user.id!==uid)throw new Error("Verification failed");
      const {error:sessionError}=await auth.client.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
      if(sessionError)throw sessionError;
      const refreshed=await auth.refreshMe();
      if(!refreshed?.phone_verified)throw new Error("Could not confirm number");
      setPhone(otpPhone.slice(3));setOtpPhone(null);setOtp("");setOtpInfo("WhatsApp verified ✓");
    }catch{setError("Incorrect or expired code. Please retry.");}
    finally{otpLock.current=false;setOtpBusy(false);}
  }
  async function verifyEmail() {
    const value = email.trim().toLowerCase();
    if (!auth.client || !auth.session || emailBusy || saving.current || auth.me?.email_verified) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(value)) { setError("Enter a valid email address."); return; }
    if (Date.now() - emailSent.current < 60000) { setEmailInfo("Please wait a minute before resending the email."); return; }
    setEmailBusy(true); setError(""); setEmailInfo(""); emailSent.current = Date.now();
    try {
      const { error } = await auth.client.auth.updateUser({ email: value }, { emailRedirectTo: CONFIG.siteUrl + "/profile/?contact=1" });
      if (error) throw error;
      setEmailInfo("Check your inbox and spam folder, then open the confirmation link. Return here and continue.");
    } catch { setError("Could not send verification email. Check that the address is available and retry later."); }
    finally { setEmailBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!uid || !auth.client || !loaded || saving.current || otpBusy || emailBusy) return;
    const value = whatsappContact(phone);
    if (!value) { setError("Enter a valid 10-digit Indian WhatsApp number starting with 6, 7, 8 or 9."); return; }
    saving.current = true; setBusy(true); setError("");
    try {
      if (!auth.me?.email_verified) {
        const current = await auth.refreshMe();
        if (!current?.email_verified) throw new Error("Verify your email using the confirmation link before continuing.");
      }
      if (CONFIG.mobileVerification && !(await auth.refreshMe())?.phone_verified) throw new Error("Verify your WhatsApp number using the code before continuing.");
      if (!phoneReadOnly) {
        const result = await auth.client.from("user_private").update({ phone: value }).eq("user_id", uid).select("user_id").maybeSingle();
        if (result.error || !result.data) throw result.error || new Error("Could not save your WhatsApp number. Try again.");
      }
      const current = await auth.refreshMe();
      if (!contactComplete(current)) throw new Error("Could not confirm your contact details. Please retry.");
      toast("Contact details saved ✓");
      router.replace(returnProfile ? "/profile/" : booking ? auth.takeNext("/events/") : await auth.routeAfterLogin("/events/"));
    } catch (err) { setError((err as Error).message || "Could not save your contact details."); }
    finally { saving.current = false; setBusy(false); }
  }
  return <section className="wrap welcome"><form className="welcome-card" data-ui-polish="welcome" onSubmit={save} noValidate>
    <span className="eyebrow">One quick step</span><h1>Contact details</h1>
    <p className="welcome-sub">Add your WhatsApp number for booking confirmations, meetup reminders and important updates. Your contact details stay private.</p>
    {loaded ? <>
      <div className="field"><label htmlFor="contact-email">Email {auth.me?.email_verified ? <span className="vtag yes">✓ Verified</span> : <span className="vtag no">Verification required</span>}</label><input id="contact-email" type="email" value={email} autoComplete="email" readOnly={!!auth.me?.email_verified} onChange={e => { setEmail(e.target.value); setError(""); setEmailInfo(""); }} />{!auth.me?.email_verified && <button type="button" className="btn btn-white btn-sm" disabled={emailBusy||busy} onClick={verifyEmail}>{emailBusy ? "Sending…" : "Send email verification"}</button>}</div>
      <div className="field"><label htmlFor="contact-whatsapp">WhatsApp number <span className="hint">Required</span></label><div className="phone-row"><span>+91</span><input autoComplete="tel-national" id="contact-whatsapp" type="tel" inputMode="tel" maxLength={20} placeholder="98765 43210" value={phone} readOnly={phoneReadOnly || !!otpPhone || otpBusy} onChange={e => { setPhone(e.target.value); setError(""); }} /></div>{CONFIG.mobileVerification && !phoneReadOnly ? <><button type="button" className="btn btn-white btn-sm" disabled={otpBusy || busy || wait>0} onClick={sendPhoneCode}>{otpBusy?"Sending…":wait>0?"Resend in "+wait+"s":otpPhone?"Resend code":"Send WhatsApp OTP"}</button>{otpPhone && <><label htmlFor="contact-otp">Verification code</label><input id="contact-otp" value={otp} inputMode="numeric" autoComplete="one-time-code" maxLength={6} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))}/><button type="button" className="btn btn-ink btn-sm" disabled={otpBusy||otp.length!==6} onClick={confirmPhoneCode}>Verify WhatsApp</button><button type="button" className="linkish" disabled={otpBusy} onClick={()=>{setOtpPhone(null);setOtp("");setOtpInfo("");}}>Change number</button></>}</> : phoneReadOnly ? <small className="vtag yes">✓ Verified</small> : <small className="hint">Enter the WhatsApp number where you receive booking updates.</small>}{otpInfo && <p role="status">{otpInfo}</p>}</div>
      {!auth.me?.email_verified && <p className="welcome-sub">A verified email is required, including when you sign in with WhatsApp.</p>}
      {emailInfo && <p role="status" className="welcome-sub">{emailInfo}</p>}
      <button type="submit" className="btn btn-ink btn-block" disabled={busy}>{busy ? "Saving…" : "Save and continue"}</button>
    </> : <p role="status">Loading your contact details…</p>}
    {error && <p role="alert" className="welcome-err">{error}</p>}
    {!loaded && error && <button type="button" className="btn btn-white" onClick={() => location.reload()}>Retry</button>}
  </form></section>;
}
