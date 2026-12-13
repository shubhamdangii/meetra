"use client";
// Small shared event pieces: who's coming (photos only), the exact location for confirmed guests,
// and the event type + cover/photo picker (with upload) used by the host and admin event forms.
import { responsiveImage } from "@/lib/responsive-images";
import { templateIsAvailable } from "@/lib/template-cities";
import { useId, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import "./attendee-avatars.css";
import { GIFT_SPORTS } from "@/lib/gift-sports";
import { EVENT_TYPES, eventCoverChoices, eventCoverPath, imgSrc, isRunningCoverType } from "@/lib/events";
import { MAX_PHOTO_MB, mapsEmbed, uploadEventImage, useAttendees, useEventLocation, useTypeUploads, type Attendees } from "@/lib/eventMedia";

/* ---------- who's coming ---------- */
export function Faces({ a, size = 34 }: { a: Attendees; size?: number }) {
  return (
    <div className="faces-row" role="img" aria-label={`Profile photos of ${a.photos.length} confirmed guests`} style={{ ["--fs" as string]: `${size}px` }}>
      {a.photos.map((p, i) => <span key={i} className="guest-face">
        {p ? <img src={p} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}} /> : null}
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2z"/></svg>
      </span>)}
    </div>
  );
}

/** All confirmed guest avatars, no names, detail cards or overflow count. */
export function WhoComing({ planRef, compact = false }: { planRef: string; seats?: number; compact?: boolean }) {
  const { attendees, error, reload } = useAttendees(planRef);
  if (error) return compact ? null : <p role="alert" className="muted">Could not load guest count. <button type="button" className="linkish" onClick={reload}>Retry</button></p>;
  if (!attendees) return compact ? null : <div className="skeleton" style={{ minHeight: 44 }} />;
  if (compact) return attendees.count > 0 ? <div className="who-compact"><Faces a={attendees} size={26}/><small><b>{attendees.count}</b> going</small></div> : null;
  return <div className="who-coming">
    {attendees.count > 0 ? <><Faces a={attendees}/><p><b>{attendees.count} {attendees.count === 1 ? "person is" : "people are"} going</b></p></> : <p className="muted">Nobody confirmed yet. Be one of the first!</p>}
    <small className="muted">Only profile photos are shown, never names.</small>
  </div>;
}

/* ---------- exact location (server decides who sees it) ---------- */
export function ExactLocation({ planRef, compact = false }: { planRef: string; compact?: boolean }) {
  const auth = useAuth();
  const loc = useEventLocation(auth.client, planRef, !!auth.session);
  if (!loc || !loc.allowed || !loc.maps_url) return null;
  const embed = mapsEmbed(loc.maps_url);
  return (
    <div className="exact-loc">
      <b>📍 Exact location</b>
      {embed && !compact && <iframe title="Exact location map" src={embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
      <a className="btn btn-ink btn-sm btn-block" href={loc.maps_url} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
    </div>
  );
}

/* ---------- event type + cover/photo picker ---------- */
export function EventTypePicker({ type, title, category, image, city, onChange, searchable = false }: { type: string; title: string; category: string; image: string; city?: string; searchable?: boolean; onChange: (v: { event_type: string; image_url: string }) => void }) {
  const auth = useAuth(); const { toast } = useApp();
  const uploads = useTypeUploads();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverGroup = useId(); const typeId = useId(); const [typeSearch, setTypeSearch] = useState("");
  const running = isRunningCoverType(type || title);
  const choices = eventCoverChoices(running ? "Run Club" : type, category, city);
  const options = [...choices, ...(running ? [] : (uploads[type] ?? []).map((src, i) => ({ src, label: `Uploaded cover ${i + 1}` })))];
  const selectedCover = image && !running ? eventCoverPath(type, city ?? "", image) : image;
  if (selectedCover && !running && !options.some(option => option.src === selectedCover)) options.push({ src: selectedCover, label: "Current saved image" });
  const availableTypes = [...new Set([...EVENT_TYPES, ...GIFT_SPORTS.map(s => s.eventType)])].sort((a,b) => a.localeCompare(b));
  const known = !type || availableTypes.includes(type);
  // "Other": the admin/host writes their own event type (photos uploaded for it are saved under that name)
  const [otherOpen, setOtherOpen] = useState(false);
  const other = otherOpen || !known;

  async function add(files: FileList | null) {
    if (!files?.length || !auth.client || !type) return;
    setBusy(true);
    let last = "", added = 0;
    for (const f of Array.from(files).slice(0, 6)) {
      try { last = await uploadEventImage(auth.client, type, f); added++; } catch (e) { toast("⚠️ " + (e as Error).message); }
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (added) { if (!running) onChange({ event_type: type, image_url: last }); toast(`${added} photo${added > 1 ? "s" : ""} added to ${type} ✓`); }
  }

  return (
    <div className="field span2 type-pick">
      {searchable && <input type="search" aria-label="Search event types" placeholder="Search event types" value={typeSearch} onChange={e => setTypeSearch(e.target.value)} />}
      <label htmlFor={typeId}>Event type</label>
      <select id={typeId} value={other ? "__other" : type || "__none"} onChange={(e) => {
        if (e.target.value === "__other") { setOtherOpen(true); onChange({ event_type: "", image_url: "" }); return; }
        setOtherOpen(false);
        const t = e.target.value === "__none" ? "" : e.target.value;
        onChange({ event_type: t, image_url: eventCoverChoices(t, category, city)[0]?.src ?? "" });
      }}>
        <option value="__none">Choose an event type…</option>
        {availableTypes.filter(t => t === type || ((!city || templateIsAvailable(t, city)) && (!searchable || t.toLowerCase().includes(typeSearch.trim().toLowerCase())))).map((t) => <option key={t} value={t}>{t}</option>)}
        <option value="__other">✦ Other (write your own)</option>
      </select>
      {other && <input aria-label="Your event type" value={type} maxLength={60} placeholder="e.g. Chess Café, Poetry Picnic" autoFocus={otherOpen && !type}
        onChange={(e) => onChange({ event_type: e.target.value, image_url: image && !image.startsWith("/images/") ? image : "" })} />}
      <fieldset className="event-cover-choices">
        <legend>Cover picture</legend>
        {running && <label><input type="radio" name={coverGroup} checked={!choices.some((choice) => choice.src === image)}
          onChange={() => onChange({ event_type: type, image_url: "" })} /> Rotate by event date</label>}
        <div className="img-grid">
          {options.map(({src, label}) => (
            <label key={src} className={selectedCover === src ? "on" : ""}>
              <input type="radio" name={coverGroup} checked={selectedCover === src} onChange={() => onChange({ event_type: type, image_url: src })} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imgSrc(src)!} {...responsiveImage(imgSrc(src)!, "120px")} alt="" loading="lazy" decoding="async" />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {type && <>
        <div className="img-add">
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
          <button type="button" className="btn btn-white btn-sm" disabled={busy || !auth.client} onClick={() => fileRef.current?.click()}>{busy ? "Uploading…" : "＋ Upload photos"}</button>
          <small className="muted">JPG, PNG or WebP up to {MAX_PHOTO_MB} MB. Images are compressed automatically and shared with this event type.</small>
        </div>
      </>}
    </div>
  );
}
