"use client";
// Small shared event pieces: who's coming (photos only), the exact location for confirmed guests,
// and the event type + cover/photo picker (with upload) used by the host and admin event forms.
import { responsiveImage } from "@/lib/responsive-images";
import { templateIsAvailable } from "@/lib/template-cities";
import { motion, useReducedMotion } from "framer-motion";
import { useId, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import "./attendee-avatars.css";
import { GIFT_SPORTS } from "@/lib/gift-sports";
import { EVENT_TYPES, eventCoverChoices, eventCoverPath, imgSrc, isRunningCoverType, isUploadedEventCover } from "@/lib/events";
import { MAX_PHOTO_MB, mapsEmbed, uploadEventCover, useAttendees, useEventLocation, type Attendees } from "@/lib/eventMedia";

/* ---------- who's coming ---------- */
const AVATAR_COLORS = ["blue", "green", "pink", "violet", "gold", "teal"] as const;
const VISIBLE_FACES = 10;

export function Faces({ a, size = 36, expandable = true }: { a: Attendees; size?: number; expandable?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const visible = expanded && expandable ? a.photos : a.photos.slice(0, VISIBLE_FACES);
  const remaining = a.photos.length - visible.length;
  return (
    <div className="guest-face-group">
      <div id={id} className="faces-row" role="img" aria-label={`${a.photos.length} confirmed booking profile avatars`} style={{ ["--fs" as string]: `${size}px` }}>
        {visible.map((p, i) => <span key={`${i}:${p ?? ""}`} className={`guest-face guest-face--${AVATAR_COLORS[i % AVATAR_COLORS.length]}`}>
          <span className="guest-face-letter" aria-hidden="true">G</span>
          {p ? <img src={p} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}} /> : null}
        </span>)}
        {remaining > 0 && <span className="guest-face guest-face-more" aria-hidden="true">+{remaining}</span>}
      </div>
      {expandable && a.photos.length > VISIBLE_FACES && <button className="guest-face-toggle linkish" type="button" aria-controls={id} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded ? "Show fewer profiles" : `Show all ${a.photos.length} profiles`}</button>}
    </div>
  );
}

/** Confirmed bookings only; never fabricate profiles for unnamed plus-ones. */
export function WhoComing({ planRef, compact = false, seats, representative }: { planRef: string; representative?: { avatarStrip: string; offlineGuests: number }; seats?: number; compact?: boolean }) {
  const { attendees, error, reload } = useAttendees(planRef);
  if (error) return compact ? null : <p role="alert" className="muted">Could not load guest count. <button type="button" className="linkish" onClick={reload}>Retry</button></p>;
  if (!attendees) return compact ? null : <div className="skeleton" style={{ minHeight: 44 }} />;
  if (compact) return attendees.count > 0 ? <div className="who-compact"><Faces key={planRef} a={attendees} size={26} expandable={false}/><small><b>{attendees.count}</b> going</small></div> : null;
  if (!Number.isInteger(attendees.count) || attendees.count < 0) return null;
  if (representative) {
    const count = attendees.count + representative.offlineGuests;
    const minimum = seats && seats > 0 ? Math.max(1, Math.floor(seats * 0.3)) : 1;
    const limit = seats && seats > 0 ? Math.min(14, Math.max(1, Math.floor(seats * 0.4))) : 14;
    return <RepresentativeGuests key={planRef} planRef={planRef} count={count} limit={limit} minimum={minimum}
      offline={representative.offlineGuests} src={representative.avatarStrip} />;
  }
  if (!attendees.count) return null;
  return <GuestPreview key={planRef} a={attendees} />;
}

function RepresentativeGuests({ planRef, count, limit, minimum, offline, src }: {
  planRef: string; count: number; limit: number; minimum: number; offline: number; src: string;
}) {
  const [open, setOpen] = useState(false);
  const noteId = useId();
  const reduceMotion = useReducedMotion();
  const shown = Math.min(limit, Math.max(minimum, count));
  const remaining = Math.max(0, count - shown);
  // Stable per event, even when the booking query refreshes.
  const start = offline ? 0 : Array.from(planRef).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 14, 0);
  return <section id="going" className={shown <= 6 && !remaining ? "event-guest-preview is-small" : "event-guest-preview"}>
    <h3 className="guest-preview-title">Who&apos;s coming
      <button type="button" aria-label="About representative avatars" aria-expanded={open}
        title={`Illustrative avatars · ${count} confirmed ${count === 1 ? "guest" : "guests"}`}
        aria-controls={noteId} onClick={() => setOpen(v => !v)}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 5.5v1.8"/>
        </svg>
      </button>
    </h3>
    <motion.div className="guest-preview-line" data-fit={remaining ? "more" : "exact"}
      aria-label={`${count} confirmed ${count === 1 ? "guest" : "guests"}, illustrative avatars`} role="group"
      style={{ ["--shown" as string]: shown }} initial={reduceMotion ? false : "rest"}
      whileInView="shown" viewport={{ once: true, amount: 0.5 }}>
      {Array.from({ length: shown }, (_, i) =>
        <motion.img key={i} src={src} alt="" draggable={false} style={{ objectPosition: `${100 * ((start + i) % 14) / 13}% center` }}
          variants={reduceMotion ? undefined : {
            rest: { y: 5, scale: .92 },
            shown: { y: 0, scale: 1, transition: { delay: i * .022, type: "spring", stiffness: 360, damping: 22 } },
          }}
          whileHover={reduceMotion ? undefined : { y: -4, scale: 1.08 }}
          whileTap={reduceMotion ? undefined : { scale: .94 }} />
      )}
      {remaining > 0 && <strong aria-live="polite" aria-label={`${remaining} more guests`}>
        <motion.span key={remaining} initial={reduceMotion ? false : { y: 3, scale: .95 }}
          animate={{ y: 0, scale: 1 }}>+{remaining}</motion.span>
      </strong>}
    </motion.div>
    <div id={noteId} hidden={!open} className="guest-preview-note">
      These avatars are fictional. {count} {count === 1 ? "guest is" : "guests are"} confirmed{offline > 0 ? ", including offline bookings reported by the organizer" : ""}.
      {remaining > 0 && ` +${remaining} means ${remaining} more ${remaining === 1 ? "guest" : "guests"}.`}
      {" "}<a href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/privacy/#event-avatars"}>Privacy policy</a>
    </div>
  </section>;
}

const PREVIEW_LIMIT = 7;

function GuestPreview({ a }: { a: Attendees }) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const photos = (Array.isArray(a.photos) ? a.photos : [])
    .filter((url): url is string => typeof url === "string" && !!url.trim() && !failed.has(url))
    .slice(0, Math.min(PREVIEW_LIMIT, a.count));
  const remaining = a.count - photos.length;

  return <section id="going" className="event-guest-preview">
    <h3>Who&apos;s coming</h3>
    <div className="event-guest-row" role="img" aria-label={`${a.count} confirmed ${a.count === 1 ? "guest" : "guests"}`}>
      {photos.map((url, i) => <img key={`${i}:${url}`} src={url} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={() => setFailed(prev => new Set(prev).add(url))} />)}
      {remaining > 0 && <span>+{remaining}</span>}
    </div>
  </section>;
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
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false); const latest = useRef({type, onChange}); latest.current = {type, onChange};
  const coverGroup = useId(); const typeId = useId(); const [typeSearch, setTypeSearch] = useState("");
  const running = isRunningCoverType(type || title);
  const choices = eventCoverChoices(running ? "Run Club" : type, category, city);
  const selectedCover = image ? eventCoverPath(running ? "Run Club" : type, city ?? "", image, category, title) : image;
  const customCover = isUploadedEventCover(image);
  const availableTypes = [...new Set([...EVENT_TYPES, ...GIFT_SPORTS.map(s => s.eventType)])].sort((a,b) => a.localeCompare(b));
  const known = !type || availableTypes.includes(type);
  // "Other": the admin/host writes their own event type.
  const [otherOpen, setOtherOpen] = useState(false);
  const other = otherOpen || !known;

  async function add(files: FileList | null) {
    const file = files?.[0];
    if (!file || !auth.client || uploadLock.current) return;
    uploadLock.current = true; setBusy(true);
    try {
      const result = await uploadEventCover(auth.client, file);
      latest.current.onChange({event_type: latest.current.type, image_url: result.url});
      toast(`Cover ready: ${result.beforeKB} KB → ${result.afterKB} KB. Save the event to apply it.`);
    } catch (e) { toast("⚠️ " + (e as Error).message); }
    finally { uploadLock.current = false; setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  return (
    <div className="field span2 type-pick" data-cover-uploading={busy ? "true" : undefined}>
      {searchable && <input type="search" aria-label="Search event types" placeholder="Search event types" value={typeSearch} onChange={e => setTypeSearch(e.target.value)} />}
      <label htmlFor={typeId}>Event type</label>
      <select disabled={busy} id={typeId} value={other ? "__other" : type || "__none"} onChange={(e) => {
        if (e.target.value === "__other") { setOtherOpen(true); onChange({ event_type: "", image_url: "" }); return; }
        setOtherOpen(false);
        const t = e.target.value === "__none" ? "" : e.target.value;
        onChange({ event_type: t, image_url: customCover ? image : eventCoverChoices(t, category, city)[0]?.src ?? "" });
      }}>
        <option value="__none">Choose an event type…</option>
        {availableTypes.filter(t => t === type || ((!city || templateIsAvailable(t, city)) && (!searchable || t.toLowerCase().includes(typeSearch.trim().toLowerCase())))).map((t) => <option key={t} value={t}>{t}</option>)}
        <option value="__other">✦ Other (write your own)</option>
      </select>
      {other && <input aria-label="Your event type" value={type} maxLength={60} placeholder="e.g. Chess Café, Poetry Picnic" autoFocus={otherOpen && !type}
        onChange={(e) => onChange({ event_type: e.target.value, image_url: image && !image.startsWith("/images/") ? image : "" })} />}
      <fieldset className="event-cover-choices" disabled={busy}>
        <legend>Cover picture</legend>
        <p className="muted">Choose one image for the event card and main event page.</p>
        {customCover && <div className="event-custom-cover"><img src={image} alt="Selected custom cover" width={224} height={126} style={{objectFit:"cover",borderRadius:12,maxWidth:"100%"}} /><strong>Custom cover selected</strong></div>}
        {running && <label><input type="radio" name={coverGroup} checked={!customCover && !choices.some((choice) => choice.src === selectedCover)}
          onChange={() => onChange({ event_type: type, image_url: "" })} /> Use the default illustration</label>}
        <div className="img-grid">
          {choices.map(({src, label}) => (
            <label key={src} className={selectedCover === src ? "on" : ""}>
              <input type="radio" name={coverGroup} checked={selectedCover === src} onChange={() => onChange({ event_type: type, image_url: src })} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imgSrc(src)!} {...responsiveImage(imgSrc(src)!, "120px")} alt="" loading="lazy" decoding="async" />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="img-add">
        <input ref={fileRef} type="file" aria-label="Upload cover image" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => add(e.target.files)} />
        <button type="button" className="btn btn-white btn-sm" disabled={busy || !auth.client} onClick={() => fileRef.current?.click()}>{busy ? "Compressing & uploading…" : customCover ? "Replace cover image" : "＋ Upload cover image"}</button>
        <small className="muted">One JPG, PNG or WebP, up to {MAX_PHOTO_MB} MB. Automatically compressed. This is the cover, not a past meetup photo.</small>
      </div>
    </div>
  );
}

