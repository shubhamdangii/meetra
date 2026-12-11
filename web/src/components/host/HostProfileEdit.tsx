"use client";
// Host desk "Edit profile": a host changes their own photo, name, about, mobile, contact email and Instagram.
// Saved at once (no team approval) through host_update_my_profile, which only touches the caller's own host row;
// city, status and the account stay with the main admins. A new photo is saved as soon as it is uploaded.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { Modal } from "../admin/shared";
import { PhotoCropper } from "../PhotoCropper";
import { compressImage } from "@/lib/imageCompress";
import { HOST_COVERS, hostCoverUrl, resolveHostCover } from "@/lib/host-covers";
import type { MyHost } from "./HostDesk";

type F = { name: string; bio: string; phone: string; email: string; instagram: string };
const TYPES = ["image/jpeg", "image/png", "image/webp"];   // iPhones turn HEIC photos into JPG when they are picked here
const MAX_MB = 15;   // before compressing in the browser (the stored file is far smaller)
const toForm = (h: MyHost): F => ({ name: h.name, bio: h.bio ?? "", phone: (h.phone ?? "").replace(/^\+91/, ""),
  email: h.email ?? "", instagram: h.instagram ?? "" });
const cleanInsta = (i: string) => i.trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
const cleanPhone = (p: string) => p.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
// our own database messages are written for people; anything else gets a plain sentence
const friendly = (e: unknown) => { const m = (e as { message?: string })?.message || ""; return /^[A-Z][^:]{3,90}\.$/.test(m) ? m : "Couldn't save. Check your internet and try again."; };

export function HostProfileEdit({ host, open, onClose, onSaved }: { host: MyHost; open: boolean; onClose: () => void; onSaved: (h: MyHost) => void }) {
  const auth = useAuth(); const { toast, confirm } = useApp();
  const [f, setF] = useState<F>(toForm(host));
  const [coverPreset, setCoverPreset] = useState<number | null>(host.cover_preset ?? null);
  const [coverOpen, setCoverOpen] = useState(false);
  const [err, setErr] = useState<{ field: keyof F | "photo" | ""; text: string } | null>(null);
  const [busy, setBusy] = useState(false); const saving = useRef(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);   // the new photo, shown while it uploads
  const [stage, setStage] = useState<"" | "compress" | "upload" | "save" | "done">("");
  useEffect(() => { if (open) { setF(toForm(host)); setCoverPreset(host.cover_preset ?? null); setCoverOpen(false); setErr(null); setStage(""); setPreview(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const set = (k: keyof F) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setErr(null); setF((x) => ({ ...x, [k]: e.target.value })); };
  // the saved values (not the half-typed form) are sent with a photo change, so the photo saves on its own
  const payload = (h: MyHost, photo: string | null, v: F = toForm(h)) => ({ name: v.name, bio: v.bio, photo_url: photo, phone: v.phone, email: v.email, instagram: v.instagram });
  const rpcSave = async (p: ReturnType<typeof payload> & { cover_preset?: number | null }) => {
    const { data, error } = await auth.client!.rpc("host_update_my_profile", { p });
    if (error) throw error;
    return data as MyHost;
  };

  function pick(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type.toLowerCase()) && !/\.(jpe?g|png|webp)$/i.test(file.name)) return setErr({ field: "photo", text: "Choose a JPG, PNG or WebP photo." });
    if (file.size > MAX_MB * 1024 * 1024) return setErr({ field: "photo", text: `That photo is too big. Choose one under ${MAX_MB} MB.` });
    setErr(null); setCropFile(file);
  }

  async function upload(file: File) {
    if (!auth.client || !auth.session || saving.current) return;
    saving.current = true; setBusy(true); setErr(null);
    const local = URL.createObjectURL(file); setPreview(local);
    try {
      setStage("compress");
      const small = await compressImage(file, "host");
      if (small.blob.size > 3 * 1024 * 1024) throw new Error("That photo is too big even after shrinking it. Try another one.");
      setStage("upload");
      const path = `hosts/${auth.session.user.id}/photo-${Date.now()}.${small.ext}`;
      const up = await auth.client.storage.from("host-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000" });
      if (up.error) throw new Error("Couldn't upload the photo. Check your internet and try again.");
      setStage("save");
      const url = auth.client.storage.from("host-media").getPublicUrl(path).data.publicUrl;
      const h = await rpcSave(payload(host, url));
      setStage("done"); onSaved(h); toast("Photo updated ✓");
    } catch (e) {
      setStage(""); setPreview(null);
      setErr({ field: "photo", text: friendly(e) });
    } finally { saving.current = false; setBusy(false); }
  }

  async function removePhoto() {
    if (saving.current || !(await confirm({ title: "Remove your photo?", body: "Guests will see your first letter instead.", ok: "Remove", danger: true }))) return;
    saving.current = true; setBusy(true); setErr(null);
    try { const h = await rpcSave(payload(host, null)); setPreview(null); setStage(""); onSaved(h); toast("Photo removed"); }
    catch (e) { setErr({ field: "photo", text: friendly(e) }); }
    finally { saving.current = false; setBusy(false); }
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (saving.current || !auth.client) return;
    // a detail the team typed in earlier (say a non-Indian number) is sent back as it is when the host didn't touch it
    const was = toForm(host);
    const v: F = { name: f.name.trim().replace(/\s+/g, " "), bio: f.bio.trim(),
      phone: f.phone === was.phone ? was.phone : cleanPhone(f.phone), email: f.email.trim().toLowerCase(),
      instagram: f.instagram === was.instagram ? was.instagram : cleanInsta(f.instagram) };
    if (v.name.length < 2 || v.name.length > 60) return setErr({ field: "name", text: "Name needs 2 to 60 characters." });
    if (v.bio.length > 400) return setErr({ field: "bio", text: "About you can be at most 400 characters." });
    if (v.phone && v.phone !== was.phone && !/^[6-9]\d{9}$/.test(v.phone)) return setErr({ field: "phone", text: "Enter a valid 10-digit mobile number." });
    if (v.email && v.email !== was.email.toLowerCase() && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v.email)) return setErr({ field: "email", text: "That email doesn't look right." });
    if (v.instagram && v.instagram !== was.instagram && !/^[A-Za-z0-9._]{1,30}$/.test(v.instagram)) return setErr({ field: "instagram", text: "Instagram usernames use letters, numbers, dots and underscores only." });
    saving.current = true; setBusy(true); setErr(null); setStage("");
    try {
      const h = await rpcSave({ ...payload(host, host.photo_url, v), cover_preset: coverPreset });
      onSaved(h); toast("Profile saved ✓ It's live now"); onClose();
    } catch (e) {
      const m = friendly(e);
      setErr({ field: /mobile/i.test(m) ? "phone" : /email/i.test(m) ? "email" : /instagram/i.test(m) ? "instagram" : /name/i.test(m) ? "name" : /about/i.test(m) ? "bio" : "", text: m });
    } finally { saving.current = false; setBusy(false); }
  }

  const bad = (k: keyof F | "photo") => err?.field === k || undefined;
  const inv = (k: keyof F) => ({ "aria-invalid": bad(k), "aria-describedby": bad(k) ? "hpe-err" : undefined });
  const fileRef = useRef<HTMLInputElement>(null);
  const choose = () => { if (!busy) fileRef.current?.click(); };
  const shown = preview ?? host.photo_url;
  const pct = { "": 0, compress: 25, upload: 60, save: 85, done: 100 }[stage];
  const stageText = { "": "", compress: "Getting your photo ready…", upload: "Uploading…", save: "Saving…", done: "Photo saved ✓" }[stage];
  return (
    <Modal open={open} onClose={() => { if (!busy) onClose(); }} title="Edit your host profile">
      <form className="hpe" onSubmit={save} noValidate>
        <div className={`hpe-photo${bad("photo") ? " bad" : ""}`}>
          <button type="button" className="hpe-av" onClick={choose} disabled={busy} aria-label={shown ? "Change your photo" : "Add your photo"}>
            {shown ? <img src={shown} alt="" /> : <span aria-hidden="true">{host.name[0]}</span>}
          </button>
          <div className="hpe-photo-side">
            <b>Profile photo</b>
            <small>JPG, PNG or WebP. A clear photo of your face works best.</small>
            <div className="hpe-photo-btns">
              <button type="button" className="btn btn-white btn-sm" onClick={choose} disabled={busy} aria-describedby={bad("photo") ? "hpe-err" : undefined}>{shown ? "Change photo" : "Upload photo"}</button>
              {host.photo_url && !busy && <button type="button" className="linkish" onClick={removePhoto}>Remove</button>}
            </div>
          </div>
          <input id="hpe-file" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden tabIndex={-1} disabled={busy}
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        {stage && <div className="hpe-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={stageText}>
          <div className="welcome-bar"><i style={{ width: `${pct}%` }} /></div><small>{stageText}</small></div>}
        <PhotoCropper file={cropFile} onCancel={() => setCropFile(null)} onDone={(fl) => { setCropFile(null); void upload(fl); }} />

        <section className="hpe-cover-section" aria-label="Profile cover">
          <div className="hpe-cover-preview">
            <img className="hp-cover-backdrop" src={resolveHostCover(coverPreset, host.gallery)} alt="" />
            <img className="hp-cover-image" src={resolveHostCover(coverPreset, host.gallery)} alt="" />
            <span className="hpe-cover-avatar">{shown ? <img src={shown} alt="" /> : host.name[0]}</span>
          </div>
          <div className="hpe-cover-heading"><div><b>Cover photo</b><small>{HOST_COVERS.find(c => c.id === coverPreset)?.label ?? "Default cover"} · visible on your public profile</small></div>
            <button type="button" className="btn btn-white btn-sm" aria-expanded={coverOpen} aria-controls="hpe-cover-choices" disabled={busy} onClick={() => setCoverOpen(x => !x)}>{coverOpen ? "Done" : "Choose cover"}</button></div>
          {coverOpen && <fieldset id="hpe-cover-choices" className="hpe-cover-choices" disabled={busy}>
            <legend>Choose your vibe</legend>
            <label className="hpe-cover-default"><input type="radio" name="host-cover" checked={coverPreset === null} onChange={() => setCoverPreset(null)} /> Use default cover</label>
            <div className="hpe-cover-grid">{HOST_COVERS.map(c => <label key={c.id} className={`hpe-cover-option${coverPreset === c.id ? " selected" : ""}`}>
              <input type="radio" name="host-cover" checked={coverPreset === c.id} onChange={() => setCoverPreset(c.id)} />
              <img src={hostCoverUrl(c.id)!} alt="" loading="lazy" /><span>{c.label}</span>
              {coverPreset === c.id && <i aria-hidden="true">✓</i>}
            </label>)}</div>
          </fieldset>}
        </section>

        <div className="field"><label htmlFor="hpe-name">Display name</label>
          <input id="hpe-name" value={f.name} onChange={set("name")} maxLength={60} autoComplete="name" {...inv("name")} /></div>
        <div className="field"><label htmlFor="hpe-bio">About me <span className="hint">{f.bio.trim().length}/400</span></label>
          <textarea id="hpe-bio" value={f.bio} onChange={set("bio")} rows={4} maxLength={400} {...inv("bio")}
            placeholder="What kind of plans you host and what guests can expect" /></div>
        <div className="field"><label htmlFor="hpe-phone">Mobile number <span className="hint">Only the team sees it</span></label>
          <div className="phone-row"><span>+91</span><input id="hpe-phone" inputMode="numeric" maxLength={17} autoComplete="tel-national" value={f.phone}
            onChange={set("phone")} {...inv("phone")} placeholder="98765 43210" /></div></div>
        <div className="field"><label htmlFor="hpe-email">Contact email <span className="hint">Only the team sees it</span></label>
          <input id="hpe-email" type="email" inputMode="email" value={f.email} onChange={set("email")} autoComplete="email" maxLength={120} {...inv("email")} placeholder="you@example.com" />
          <small className="hint">This doesn&apos;t change the email you log in with.</small></div>
        <div className="field"><label htmlFor="hpe-insta">Instagram username <span className="hint">Optional</span></label>
          <input id="hpe-insta" value={f.instagram} onChange={set("instagram")} autoComplete="off" maxLength={80} {...inv("instagram")} placeholder="@yourhandle" /></div>

        {err && <p id="hpe-err" className="welcome-err" role="alert">{err.text}</p>}
        <p className="hpe-note">Changes go live right away. Your city and host status are managed by the minglos team.</p>
        <div className="hpe-actions">
          <button type="button" className="btn btn-white" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-ink" disabled={busy}>{busy && (stage === "" || stage === "done") ? "Saving…" : "Save changes"}</button>
        </div>
      </form>
    </Modal>
  );
}
