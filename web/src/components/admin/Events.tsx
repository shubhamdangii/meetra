"use client";
import { PublicVenueEditor } from "./PublicVenueEditor";
import EventPreviewPhotos from "./EventPreviewPhotos";
import { CapacityAction } from "./CapacityAction";
import { EventPhotoAlbumButton } from "../EventPhotoAlbums";
// Events: drafts are edited freely; a main admin's change to the live site is applied at once (the other admin gets an FYI).
import { motion } from "framer-motion";
import Link from "next/link";
import CopyPlanLink from "../CopyPlanLink";
import RegistrationPoster from "../RegistrationPoster";
import { customPlanId, normalizeRetiredTemplateCover } from "@/lib/events";
import { useMemo, useState } from "react";
import { useApp } from "../AppProvider";
import { paymentImage } from "../ManualSeatPayment";
import { CATS, CITIES, Chip, Empty, Modal, cityName, fmtDT, fromLocalInput, nowLocalInput, toLocalInput, useAsk, useCall, useRpc, istMs } from "./shared";
import { cityLabel } from "@/lib/cities";
import { CATEGORIES } from "@/lib/data";
import { EventTypePicker } from "../EventBits";
import { DiaryUploader } from "../Diary";
import { EventLibrary, type DashboardEventScope } from "../EventLibrary";
import { MAPS_HINT, isMapsUrl } from "@/lib/eventMedia";
import { useAuth } from "../AuthProvider";
import { useEffect, useRef } from "react";
import { CONFIG } from "@/lib/config";

/** Type, photo and exact location live outside the public event lists: load them for the events the caller manages. */
export type EventExtras = { id: number; event_type: string | null; image_url: string | null; maps_url: string | null; is_active?: boolean; address?: string | null; landmark?: string | null; meeting_point?: string | null; audience?: string; day_part?: string | null };
export function useEventExtras(ids: number[] | null, version?: unknown) {
  const query = useRpc<EventExtras[]>("event_extras", { p_ids: ids ?? [] }, !!ids?.length);
  const key = ids?.join(",") ?? "";
  const previousVersion = useRef(version);
  useEffect(() => { if (previousVersion.current !== version) { previousVersion.current = version; if (ids?.length) void query.reload(); } }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => new Map((query.data ?? []).map(x => [x.id, x])), [query.data, key]);
}

export type AdminEvent = {
  id: number; plan_ref: string; title: string; city_slug: string; category: string; host_id: number | null; host_name: string | null;
  starts_at: string; ends_at: string; booking_closes_at: string; area: string; price: number; price_type: string; seats: number;
  emoji: string; blurb: string; steps: string[]; tags: string[]; status: string; display_status: string;
  confirmed: number; pending: number; waitlisted: number; pending_req: string | null; cancel_reason: string | null; created_by_name: string | null; updated_at: string;
  category_other?: string | null; audience?: string; day_part?: string | null; event_type?: string | null; image_url?: string | null; maps_url?: string | null; is_active?: boolean; address?: string | null; landmark?: string | null; meeting_point?: string | null;
};
export type AdminHost = { id: number; name: string; city_slug: string; status: string };

export type EventFormValue = {
  joinMode?: string;
  inviteEmails?: string;
  title: string; city_slug: string; category: string; other: string; host_id: string; starts: string; ends: string; closes: string; area: string;
  price: string; price_type: string; seats: string; emoji: string; blurb: string; steps: string; tags: string;
  event_type: string; image_url: string; maps_url: string; address: string; landmark: string; meeting_point: string; audience: string; day_part: string;
};
export const blankEvent = (city = CONFIG.defaultCity): EventFormValue => ({ title: "", city_slug: city, category: "food", other: "", host_id: "", starts: "", ends: "", closes: "", area: "",
  price: "0", price_type: "free", seats: "8", emoji: "✨", blurb: "", steps: "", tags: "", event_type: "", image_url: "", maps_url: "", address: "", landmark: "", meeting_point: "", audience: "mixed", day_part: "" });
export const eventToForm = (e: Partial<AdminEvent> & Record<string, unknown>): EventFormValue => ({
  joinMode: typeof e.join_mode === "string" ? e.join_mode : undefined,
  inviteEmails: Array.isArray(e.invite_emails) ? e.invite_emails.join("\n") : "",
  title: String(e.title ?? ""), city_slug: String(e.city_slug ?? CONFIG.defaultCity), category: String(e.category ?? "food"), other: String(e.category_other ?? ""), host_id: e.host_id != null ? String(e.host_id) : "",
  starts: toLocalInput(e.starts_at as string), ends: toLocalInput(e.ends_at as string), closes: toLocalInput(e.booking_closes_at as string), area: String(e.area ?? ""),
  price: String(e.price ?? 0), price_type: String(e.price_type ?? "reservation"), seats: String(e.seats ?? 12), emoji: String(e.emoji ?? "✨"),
  blurb: String(e.blurb ?? ""), steps: ((e.steps as string[]) ?? []).join("\n"), tags: ((e.tags as string[]) ?? []).join(", "),
  event_type: String(e.event_type ?? ""), image_url: normalizeRetiredTemplateCover(String(e.image_url ?? "")), maps_url: String(e.maps_url ?? ""),
  address: String(e.address ?? ""), landmark: String(e.landmark ?? ""), meeting_point: String(e.meeting_point ?? ""), audience: String((e as { audience?: string }).audience ?? "mixed"), day_part: String((e as { day_part?: string | null }).day_part ?? ""),
});
export const formToPayload = (f: EventFormValue) => ({
  ...(f.joinMode ? { join_mode: f.joinMode, ...(f.joinMode === "invite" ? { invite_emails: inviteEmails(f) } : {}) } : {}),
  title: f.title.trim(), city_slug: f.city_slug, category: f.category, category_other: f.category === "other" ? f.other.trim() : null,
  host_id: f.host_id ? Number(f.host_id) : null,
  starts_at: fromLocalInput(f.starts), ends_at: fromLocalInput(f.ends), booking_closes_at: f.closes ? fromLocalInput(f.closes) : defaultBookingClose(f),
  area: f.area.trim(), price: f.price_type === "free" ? 0 : Number(f.price) || 0, price_type: f.price_type, seats: Number(f.seats) || 8, emoji: f.emoji.trim() || "✨",
  blurb: f.blurb.trim(), steps: f.steps.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 6),
  tags: f.tags.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4),
  event_type: f.event_type.trim() || null, image_url: normalizeRetiredTemplateCover(f.image_url.trim()) || null, maps_url: f.maps_url.trim() || null,
  address: f.address.trim() || null, landmark: f.landmark.trim() || null, meeting_point: f.meeting_point.trim() || null, audience: f.audience || "mixed", day_part: f.day_part || null,
});

const inviteEmails = (f: EventFormValue) => [...new Set((f.inviteEmails ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean))];

export function defaultBookingClose(f: Pick<EventFormValue, "starts" | "ends" | "price_type" | "price">): string | null {
  if (f.price_type === "free" || Number(f.price) === 0) return Number.isFinite(istMs(f.ends)) ? fromLocalInput(f.ends) : null;
  return Number.isFinite(istMs(f.starts)) ? new Date(istMs(f.starts) - 2 * 3600e3).toISOString() : null;
}

/** Same date rules as the database, so mistakes show up before saving. */
/** original: the saved event when editing. Then "already past" is only checked for the times that were changed,
 *  so an event whose bookings already closed can still get a new area, seats and so on (like the database allows). */
type ValidationOptions = { allowPastStart?: boolean; original?: EventFormValue; publish?: boolean };

export function eventFormIssue(f: EventFormValue, opts: ValidationOptions = {}, onlyStep?: number) {
  const issue = (step: number, field: string, message: string) => ({ step, field, message });
  if (onlyStep === undefined || onlyStep === 0) {
    if (f.title.trim().length < 3) return issue(0, "Title *", "Title must be at least 3 characters long.");
    if (f.category === "other" && f.other.trim().length < 2) return issue(0, "Your category *", "Enter a category, such as Poetry.");
  }
  if (onlyStep === undefined || onlyStep === 1) {
    if (f.area.trim().length < 2) return issue(1, "Area *", "Area is required. For example, Prahlad Nagar.");
    if (f.maps_url.trim() && !isMapsUrl(f.maps_url)) return issue(1, "Exact location (Google Maps link)", "Enter a valid Google Maps link or clear the field.");
    if (opts.publish && !f.maps_url.trim() && f.address.trim().length < 3) return issue(1, "Full address", "Add the venue address or Google Maps link.");
    const start = istMs(f.starts), end = istMs(f.ends);
    if (!Number.isFinite(start)) return issue(1, "Starts (IST) *", "Start date and time are required.");
    if (!Number.isFinite(end)) return issue(1, "Ends (IST) *", "End date and time are required.");
    const o = opts.original, startMoved = !o || o.starts !== f.starts || o.ends !== f.ends;
    if (!opts.allowPastStart && startMoved && start <= Date.now()) return issue(1, "Starts (IST) *", "Start time must be in the future.");
    if (end <= start) return issue(1, "Ends (IST) *", "End time must be after the start time.");
    if (end - start > 7 * 864e5) return issue(1, "Ends (IST) *", "Choose an end time within 7 days of the start.");
    const cutoff = f.closes ? istMs(f.closes) : Date.parse(defaultBookingClose(f) ?? "");
    const maxClose = f.price_type === "free" || Number(f.price) === 0 ? end : start;
    if (!Number.isFinite(cutoff) || cutoff > maxClose) return issue(1, "Booking closes (IST)", "Booking must close by the event end for free seats or by the start for paid seats.");
    if ((!o || o.closes !== f.closes || startMoved) && cutoff <= Date.now() && opts.publish) return issue(1, "Booking closes (IST)", "Choose a booking cutoff in the future.");
  }
  if (onlyStep === undefined || onlyStep === 2) {
    const seats = Number(f.seats);
    if (!(Number.isInteger(seats) && seats >= 2 && seats <= 500)) return issue(2, "Seats *", "Choose between 2 and 500 seats.");
    const price = Number(f.price);
    if (f.price_type !== "free" && !(price >= 0 && price <= 100000)) return issue(2, "Price ₹", "Enter a price from ₹0 to ₹1,00,000.");
    if (opts.publish && f.blurb.trim().length < 20) return issue(2, "Description", "Description must contain at least 20 characters.");
    if (opts.publish && !f.steps.trim()) return issue(2, "How it unfolds (one step per line, max 6)", "Add the event itinerary.");
  }
  if (opts.publish && (onlyStep === undefined || onlyStep === 0) && !f.image_url.trim()) return issue(0, "Cover image", "Select a cover image before publishing.");
  return null;
}

export function validateEvent(f: EventFormValue, opts: ValidationOptions = {}): string | null {
  return eventFormIssue(f, opts)?.message ?? null;
}

/** Who can come: mixed / girls only / boys only. */
export function AudiencePick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="field"><label>Who can come</label>
      <div className="aud-pick" role="radiogroup" aria-label="Who can come">{([["mixed", "👫 Everyone"], ["women", "👩 Girls only"], ["men", "👨 Boys only"]] as const).map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>))}</div>
    </div>
  );
}
/** Day or night event. Picked automatically from the start time until someone chooses. */
export function DayPartPick({ value, starts, onChange }: { value: string; starts: string; onChange: (v: string) => void }) {
  const auto = starts && /T\d\d:/.test(starts) ? (Number(starts.slice(11, 13)) < 17 ? "day" : "night") : "";
  const cur = value || auto;
  return (
    <div className="field"><label>Day or night</label>
      <div className="aud-pick" role="radiogroup" aria-label="Day or night">{([["day", "☀️ Day event"], ["night", "🌙 Night event"]] as const).map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={cur === k} className={cur === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>))}</div>
      <small className="muted">{value ? "Chosen by you." : auto ? "Picked from the start time. Tap to change." : "Set from the start time."}</small>
    </div>
  );
}

/* ---------- more dates: tap any dates on a small calendar (like picking alarm days), all at once ---------- */
export const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** days/weeks: older "repeat on weekdays" rule (still understood); extra: dates picked one by one on the calendar. */
export type Repeat = { days: number[]; weeks: number; extra?: string[] };
const ymdOf = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
/** The first date plus every picked date (and weekday-rule date), sorted, no duplicates, never before the first date. */
export function repeatDates(firstYmd: string, r: Repeat): string[] {
  if (!firstYmd) return [];
  const out = new Set<string>([firstYmd]);
  if (r.days.length) {
    const [y, m, d] = firstYmd.split("-").map(Number); const start = new Date(y, m - 1, d);
    for (let i = 0; i < r.weeks * 7; i++) { const x = new Date(start); x.setDate(start.getDate() + i); if (r.days.includes(x.getDay())) out.add(ymdOf(x)); }
  }
  for (const e of r.extra ?? []) if (e >= firstYmd) out.add(e);
  return [...out].sort();
}
/** The form copied onto every repeat date (same start/end time; an end before the start means it ends the next day). */
export function expandRepeat(f: EventFormValue, r: Repeat): EventFormValue[] {
  if (!f.starts) return [f];
  const st = f.starts.slice(11, 16), en = (f.ends || f.starts).slice(11, 16), first = f.starts.slice(0, 10);
  const firstEndDay = (f.ends || f.starts).slice(0, 10);
  const dayOffset = Math.round((Date.parse(firstEndDay) - Date.parse(first)) / 864e5);
  const p = (n: number) => String(n).padStart(2, "0");
  return repeatDates(first, r).map((ymd) => {
    if (ymd === first) return f;
    const e = new Date(`${ymd}T${en}`); e.setDate(e.getDate() + dayOffset);
    return { ...f, starts: `${ymd}T${st}`, ends: `${e.getFullYear()}-${p(e.getMonth() + 1)}-${p(e.getDate())}T${en}`, closes: f.closes ? toLocalInput(new Date(istMs(f.closes) + (Date.parse(ymd) - Date.parse(first))).toISOString()) : "" };
  });
}

export function RepeatPick({ value, onChange, firstYmd }: { value: Repeat; onChange: (r: Repeat) => void; firstYmd: string }) {
  const all = repeatDates(firstYmd, value); const n = all.length;
  if (!firstYmd) return <div className="field span2 rep"><label>More dates</label><small className="muted">Pick the first date and time above, then tap more dates here.</small></div>;
  const [y, m, d] = firstYmd.split("-").map(Number); const first = new Date(y, m - 1, d);
  const grid: Date[] = []; const g0 = new Date(first); g0.setDate(first.getDate() - first.getDay());   // from the Sunday of that week, 5 weeks
  for (let i = 0; i < 35; i++) { const x = new Date(g0); x.setDate(g0.getDate() + i); grid.push(x); }
  const set = (extra: string[]) => onChange({ days: [], weeks: value.weeks, extra: extra.filter((e) => e > firstYmd) });
  const picked = new Set(all);
  const toggle = (ymd: string) => set(picked.has(ymd) ? all.filter((x) => x !== ymd) : [...all, ymd]);
  const fill = (ok: (x: Date) => boolean) => set(grid.filter((x) => ymdOf(x) > firstYmd && ok(x)).map(ymdOf));
  const mon = (x: Date) => x.toLocaleString("en-IN", { month: "short" });
  return (
    <div className="field span2 rep">
      <label>More dates <span className="hint">tap every date you want, all at once</span></label>
      <div className="rep-presets">
        <button type="button" className={n === 1 ? "on" : ""} onClick={() => set([])}>Only this date</button>
        <button type="button" onClick={() => fill(() => true)}>Every day</button>
        <button type="button" onClick={() => fill((x) => x.getDay() === 0 || x.getDay() === 6)}>Weekends</button>
        <button type="button" onClick={() => fill((x) => x.getDay() === first.getDay())}>Same day every week</button>
      </div>
      <div className="rep-cal" role="group" aria-label="Pick dates">
        {WEEKDAYS.map((w, i) => <b key={"h" + i} aria-hidden="true">{w}</b>)}
        {grid.map((x) => { const k = ymdOf(x), past = k < firstYmd, on = picked.has(k), isFirst = k === firstYmd;
          return <button key={k} type="button" disabled={past || isFirst} aria-pressed={on} aria-label={`${WEEKDAY_NAMES[x.getDay()]} ${x.getDate()} ${mon(x)}`}
            className={`${on ? "on" : ""}${isFirst ? " first" : ""}`} onClick={() => toggle(k)}>{x.getDate() === 1 || isFirst ? <small>{mon(x)}</small> : null}{x.getDate()}</button>; })}
      </div>
      <small className="muted">{n === 1 ? "One date. Tap more dates above to add them together." : `${n} dates: ${all.map((k) => { const [, mm, dd] = k.split("-").map(Number); return `${dd} ${new Date(2000, mm - 1, 1).toLocaleString("en-IN", { month: "short" })}`; }).join(", ")}. Same time on each.`}</small>
    </div>
  );
}

type CreatorCampaign = {token:string;enabled:boolean;limit:number;claimed:number;checked_in:number;remaining:number};
function BollyTechInvitationQr() {
  const {client}=useAuth();
  const [campaign,setCampaign]=useState<CreatorCampaign|null>(null);
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState(false);
  const [art,setArt]=useState<File|null>(null);
  const lock=useRef(false);
  async function load(enabled:boolean|null=null) {
    if(!client || lock.current)return;
    lock.current=true;setBusy(true);setNote("");
    try {
      const {data,error}=await client.rpc("admin_bollytech_invitation",{p_enabled:enabled,p_limit:null});
      if(error || !data)throw new Error(error?.message ?? "Could not load invitation");
      setCampaign(data);
    } catch(e){setNote(e instanceof Error?e.message:"Could not load invitation");}
    finally{lock.current=false;setBusy(false);}
  }
  useEffect(()=>{void load();},[client]);
  const url=campaign?.enabled ? new URL("/e/bhilwara/bollytech-pre-new-year-party/?invite="+encodeURIComponent(campaign.token),CONFIG.siteUrl).href : "";
  async function download(poster:boolean) {
    if(!url || lock.current)return;
    lock.current=true;setBusy(true);setNote("");
    let artUrl="";
    try {
      const {default:QRCode}=await import("qrcode");
      const qr=document.createElement("canvas");
      await QRCode.toCanvas(qr,url,{width:720,margin:4,errorCorrectionLevel:"M",color:{dark:"#141414",light:"#ffffff"}});
      const {default:scan}=await import("jsqr");
      const pixels=qr.getContext("2d")!.getImageData(0,0,qr.width,qr.height);
      if(scan(pixels.data,pixels.width,pixels.height)?.data!==url)throw new Error("QR verification failed");
      let output=qr;
      if(poster){
        output=document.createElement("canvas");output.width=1440;
        const logo=new Image();logo.src=(process.env.NEXT_PUBLIC_BASE_PATH??"")+"/images/brand/primary-olive.webp";await logo.decode();
        let photo:HTMLImageElement|null=null;
        if(art){artUrl=URL.createObjectURL(art);photo=new Image();photo.src=artUrl;await photo.decode();}
        const imageHeight=photo?Math.round(output.width*photo.naturalHeight/photo.naturalWidth):640;
        if(imageHeight>6000)throw new Error("Choose a portrait or square artwork.");
        const footerOffset=photo?160:0;
        output.height=imageHeight+1050+footerOffset;
        const ctx=output.getContext("2d");if(!ctx)throw new Error("Canvas unavailable");
        ctx.fillStyle="#fbf8ea";ctx.fillRect(0,0,output.width,output.height);
        if(photo){ctx.drawImage(photo,0,0,1440,imageHeight);const lh=120,lw=lh*logo.naturalWidth/logo.naturalHeight;ctx.drawImage(logo,(1440-lw)/2,imageHeight+20,lw,lh);}
        else {
          const lh=150,lw=lh*logo.naturalWidth/logo.naturalHeight;
          ctx.drawImage(logo,(1440-lw)/2,80,lw,lh);
          ctx.fillStyle="#314300";ctx.textAlign="center";ctx.font="800 128px Arial";ctx.fillText("BOLLYTECH",720,365);ctx.font="700 56px Arial";ctx.fillText("Creator invitation",720,465);
          ctx.font="400 40px Arial";ctx.fillText("26 December · Bhilwara",720,540);
        }
        ctx.fillStyle="#314300";ctx.textAlign="center";ctx.font="800 48px Arial";ctx.fillText("COMPLIMENTARY SOLO PASS · ₹0",720,imageHeight+footerOffset+85);
        ctx.drawImage(qr,360,imageHeight+footerOffset+120,720,720);
        ctx.font="700 42px Arial";ctx.fillText("Scan to claim your personal entry pass",720,imageHeight+footerOffset+915);
        ctx.font="400 30px Arial";ctx.fillText("One guest per account · Limited invitations",720,imageHeight+footerOffset+980);
        const px=ctx.getImageData(360,imageHeight+footerOffset+120,720,720);
        if(scan(px.data,px.width,px.height)?.data!==url)throw new Error("Poster QR verification failed");
      }
      const blob=await new Promise<Blob|null>(resolve=>output.toBlob(resolve,"image/png"));
      if(!blob)throw new Error("Image export failed");
      const link=URL.createObjectURL(blob);const a=document.createElement("a");a.href=link;a.download=poster?"minglos-bollytech-creator-invitation.png":"minglos-bollytech-creator-qr.png";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(link),60000);
      setNote("QR decoded successfully. Image downloaded.");
    }catch(e){setNote(e instanceof Error?e.message:"QR export failed");}
    finally{if(artUrl)URL.revokeObjectURL(artUrl);lock.current=false;setBusy(false);}
  }
  return <section className="event-advanced" aria-label="BollyTech creator invitations">
    <h3>Creator invitations</h3>
    <p>One shareable QR, one complimentary solo pass per account. Regular paid tickets remain separate.</p>
    {campaign && <><p><b>{campaign.claimed}/{campaign.limit}</b> claimed · {campaign.checked_in} checked in · {campaign.remaining} available</p>
      <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={()=>void load(!campaign.enabled)}>{campaign.enabled?"Pause free invitations":"Enable free invitations"}</button>
      {url && <><p><a href={url} target="_blank" rel="noopener noreferrer">Open invitation link</a></p><div className="field"><label>Approved logo-free invitation artwork (optional)</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setArt(e.target.files?.[0]??null)}/></div><button className="btn btn-ink btn-sm" type="button" disabled={busy} onClick={()=>void download(true)}>Download invitation + working QR</button> <button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={()=>void download(false)}>Download QR only</button></>}
    </>}
    <p role="status">{note || (busy?"Working…":"")}</p>
  </section>;
}

function BollyTechPaymentQr({ configured }: { configured: boolean }) {
  const { client } = useAuth();
  const [file, setFile] = useState<File|null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(configured);
  const [note, setNote] = useState("");
  const lock = useRef(false);
  async function save() {
    if (!client || !file || lock.current) return;
    lock.current = true;
    setBusy(true);
    setNote("");
    try {
      const image = await paymentImage(file);
      const jpeg = new Image();
      jpeg.src = "data:image/jpeg;base64," + image;
      await jpeg.decode();
      const canvas = document.createElement("canvas");
      canvas.width = jpeg.naturalWidth;
      canvas.height = jpeg.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Couldn’t check the QR.");
      ctx.drawImage(jpeg, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { default: scan } = await import("jsqr");
      const qr = scan(pixels.data, pixels.width, pixels.height)?.data;
      if (!qr || !/^upi:\/\/pay\?/i.test(qr) || !new URL(qr).searchParams.get("pa")) {
        throw new Error("Couldn’t scan this UPI QR. Try the original image from the payment app.");
      }
      const { error } = await client.rpc("admin_set_bollytech_upi_qr", { p_image: image });
      if (error) throw new Error(error.message);
      setReady(true);
      setFile(null);
      setNote("Payment QR saved for BollyTech.");
    } catch (error) {
      setNote(error instanceof Error && error.message ? error.message : "Couldn’t read the QR image. Use the original from the UPI app.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return <fieldset className="field">
    <legend>BollyTech payment QR</legend>
    <small>{ready ? "A QR is configured." : "Upload the official host or Minglos UPI QR before guests pay."} Verify the receiving account before saving.</small>
    <input type="file" aria-label="UPI QR image" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => setFile(event.target.files?.[0] ?? null)}/>
    <button type="button" className="btn btn-ink btn-sm" onClick={() => void save()} disabled={busy || !file}>Save payment QR</button>
    {note && <p role="status">{note}</p>}
  </fieldset>;
}

export function EventForm({ creating, value, onChange, hosts, lockCity, hideHost, step, adminUX = true, error, editJoinMode = true }: { editJoinMode?: boolean; creating?: boolean; value: EventFormValue; onChange: (f: EventFormValue) => void; hosts: AdminHost[]; lockCity?: boolean; hideHost?: boolean; step?: number; adminUX?: boolean; error?: { field: string; message: string } | null }) {
  const set = (k: keyof EventFormValue, v: string) => onChange({ ...value, [k]: v, ...(k === "city_slug" ? { host_id: "" } : {}) });
  const cityHosts = hosts.filter((h) => h.city_slug === value.city_slug && h.status === "active");
  const min = nowLocalInput();
  const closesAt = value.closes || toLocalInput(defaultBookingClose(value));
  const errorAttrs = (field: string) => error?.field === field ? { "aria-invalid": true, "aria-describedby": "host-event-field-error" } : {};
  const fieldError = (field: string) => error?.field === field
    ? <small id="host-event-field-error" className="form-msg err" role="alert">{error.message}</small>
    : null;
  const cats = CATEGORIES as { id: string; label: string; icon: string }[];
  return (
    <div className="adm-form admin-event-form">
      <div style={{ display: step === undefined || step === 0 ? "contents" : "none" }}>
      {adminUX && <h4 className="span2 event-form-section" data-editor-section="basics">Basic information</h4>}
      <div className="field span2"><label>Title *</label><input aria-label="Title *" {...errorAttrs("Title *")} value={value.title} maxLength={100} onChange={(e) => set("title", e.target.value)} placeholder="Sunday Board Games Brunch" />{fieldError("Title *")}</div>
      <div className="field"><label>City *</label><select aria-label="City *" value={value.city_slug} disabled={lockCity} onChange={(e) => set("city_slug", e.target.value)}>{!CITIES.includes(value.city_slug) && <option value={value.city_slug} disabled>{value.city_slug ? cityName(value.city_slug) + " (inactive)" : "Choose an active city"}</option>}{CITIES.map((c) => <option key={c} value={c}>{cityName(c)}</option>)}</select></div>
      <div className="field"><label>Category *</label><select aria-label="Category *" value={value.category} onChange={(e) => set("category", e.target.value)}>{CATS.map((c) => { const k = cats.find((x) => x.id === c); return <option key={c} value={c}>{k ? `${k.icon} ${k.label}` : c}</option>; })}<option value="other">✦ Other (write your own)</option></select></div>
      <AudiencePick value={value.audience} onChange={(v) => set("audience", v)} />
      <DayPartPick value={value.day_part} starts={value.starts} onChange={(v) => set("day_part", v)} />
      {value.category === "other" && <div className="field"><label>Your category *</label><input aria-label="Your category *" {...errorAttrs("Your category *")} value={value.other} maxLength={40} placeholder="e.g. Poetry, Chess, Gardening" onChange={(e) => set("other", e.target.value)} autoFocus />{fieldError("Your category *")}</div>}
      {!hideHost && <div className="field"><label>Host</label><select aria-label="Host" value={value.host_id} onChange={(e) => set("host_id", e.target.value)}>
        <option value="">Assign later (shows "Host will be assigned soon")</option>{cityHosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        {!cityHosts.length && <small className="muted">No active hosts in {cityName(value.city_slug)} yet. Add one in the Hosts tab.</small>}</div>}
      {adminUX && <h4 className="span2 event-form-section" data-editor-section="cover">Cover image</h4>}
      <EventTypePicker city={value.city_slug} searchable={adminUX} title={value.title} category={value.category} type={value.event_type} image={value.image_url} onChange={(x) => onChange({ ...value, ...x })} />
      {fieldError("Cover image")}
      </div><div style={{ display: step === undefined || step === 1 ? "contents" : "none" }}>
      {adminUX && <h4 className="span2 event-form-section" data-editor-section="location">Location and venue</h4>}
      <div className="field"><label>Area *</label><input aria-label="Area *" {...errorAttrs("Area *")} value={value.area} maxLength={60} onChange={(e) => set("area", e.target.value)} placeholder="e.g. neighbourhood or area" />{fieldError("Area *")}</div>
      <div className="field"><label>Exact location (Google Maps link)</label><input aria-label="Exact location (Google Maps link)" type="url" inputMode="url" value={value.maps_url} maxLength={500} placeholder="https://maps.app.goo.gl/…" onChange={(e) => set("maps_url", e.target.value)} aria-invalid={!!value.maps_url.trim() && !isMapsUrl(value.maps_url)} {...errorAttrs("Exact location (Google Maps link)")} />
        <small className="muted">{value.maps_url.trim() && !isMapsUrl(value.maps_url) ? "⚠️ " + MAPS_HINT : "Optional. Confirmed, paid (or free) guests see it at the scheduled venue release time."}</small>{fieldError("Exact location (Google Maps link)")}</div>
      <div className="field"><label>Landmark <span className="hint">public area only, not the exact venue</span></label><input aria-label="Landmark" value={value.landmark} maxLength={120} placeholder="e.g. Opposite Law Garden, next to the metro exit" onChange={(e) => set("landmark", e.target.value)} /></div>
      <div className="field"><label>Meeting point <span className="hint">private until venue release</span></label><input aria-label="Meeting point" value={value.meeting_point} maxLength={200} placeholder="e.g. Host waits at the entrance with a yellow minglos card" onChange={(e) => set("meeting_point", e.target.value)} /></div>
      <div className="field span2"><label>Full address <span className="hint">only confirmed guests</span></label><input aria-label="Full address" {...errorAttrs("Full address")} value={value.address} maxLength={200} placeholder="Venue name, floor, street" onChange={(e) => set("address", e.target.value)} />{fieldError("Full address")}</div>
      {adminUX && <h4 className="span2 event-form-section" data-editor-section="schedule">Schedule (IST)</h4>}
      <div className="field"><label>Starts (IST) *</label><input aria-label="Starts (IST) *" {...errorAttrs("Starts (IST) *")} type="datetime-local" min={min} value={value.starts} onChange={(e) => { const v = e.target.value; onChange({ ...value, starts: v, closes: "", ...(value.ends && value.ends <= v ? { ends: "" } : {}) }); }} />{fieldError("Starts (IST) *")}</div>
      <div className="field"><label>Ends (IST) *</label><input aria-label="Ends (IST) *" {...errorAttrs("Ends (IST) *")} type="datetime-local" min={value.starts || min} value={value.ends} onChange={(e) => onChange({ ...value, ends: e.target.value, closes: "" })} />{fieldError("Ends (IST) *")}</div>
      <div className="field"><label>Booking closes (IST)</label><input aria-label="Booking closes (IST)" {...errorAttrs("Booking closes (IST)")} type="datetime-local" value={closesAt} onChange={(e) => set("closes", e.target.value)} />
        <small className="muted">Default: free until event ends; paid 2 hours before start. Editable.</small><button type="button" className="adm-link" onClick={() => set("closes", "")}>Use default deadline</button>{fieldError("Booking closes (IST)")}</div>
      </div><div style={{ display: step === undefined || step === 2 ? "contents" : "none" }}>
      {adminUX && <h4 className="span2 event-form-section" data-editor-section="seats">Seats and price</h4>}
      <div className="field"><label>Seats *</label><input aria-label="Seats *" {...errorAttrs("Seats *")} type="number" min={2} max={500} value={value.seats} onChange={(e) => set("seats", e.target.value)} />{fieldError("Seats *")}</div>
      {editJoinMode && <div className="field span2">
        <label>How guests join<select value={value.joinMode ?? "review"} onChange={e => set("joinMode", e.target.value)}>
          <option value="review">Approval required</option>
          <option value="instant">Auto-approve</option>
          <option value="invite">Invite only</option>
        </select></label>
        {value.joinMode === "invite" && <label>Invited email addresses
          <textarea rows={4} maxLength={64000} value={value.inviteEmails ?? ""} onChange={e => set("inviteEmails", e.target.value)} placeholder="One confirmed account email per line"/>
        </label>}
      </div>}
      <div className="field"><label>Price type</label><select aria-label="Price type" value={value.price_type} onChange={(e) => onChange({ ...value, price_type: e.target.value, closes: "", ...(e.target.value === "free" ? { price: "0" } : {}) })}>
        {[["reservation", "Seat reservation"], ["per person", "Per person"], ["free", "Free"], ["estimate", "Estimate"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      {value.price_type !== "free" && <div className="field"><label>Price ₹</label><input aria-label="Price ₹" {...errorAttrs("Price ₹")} type="number" inputMode="numeric" min={0} max={100000} value={value.price} onChange={(e) => onChange({ ...value, price: e.target.value, closes: "" })} />{fieldError("Price ₹")}</div>}
      {adminUX && <h4 className="span2 event-form-section" data-editor-section="description">Event description</h4>}
      <div className="field"><label>Emoji</label><input aria-label="Emoji" value={value.emoji} maxLength={4} onChange={(e) => set("emoji", e.target.value)} /></div>
      <div className="field span2"><label>Description, requirements and expenses *</label><textarea aria-label="Description" {...errorAttrs("Description")} rows={3} maxLength={600} placeholder="Activity, equipment, expenses if applicable, and age restriction only if needed." value={value.blurb} onChange={(e) => set("blurb", e.target.value)} />{fieldError("Description")}</div>
      <div className="field span2"><label>How it unfolds (one step per line, max 6)</label><textarea aria-label="How it unfolds (one step per line, max 6)" {...errorAttrs("How it unfolds (one step per line, max 6)")} rows={3} value={value.steps} onChange={(e) => set("steps", e.target.value)} />{fieldError("How it unfolds (one step per line, max 6)")}</div>
      <div className="field span2"><label>Tags (comma separated, max 4)</label><input aria-label="Tags (comma separated, max 4)" value={value.tags} onChange={(e) => set("tags", e.target.value)} placeholder="Beginner friendly, Come Alone Club" /><label className="check"><input type="checkbox" checked={value.tags.split(",").some(t=>t.trim().toLowerCase()==="come alone club")} onChange={e=>{const others=value.tags.split(",").map(t=>t.trim()).filter(t=>t&&t.toLowerCase()!=="come alone club");set("tags",(e.target.checked?["Come Alone Club",...others.slice(0,3)]:others).join(", "));}}/> Come Alone Club (one seat per booking)</label></div>
      </div>
    </div>
  );
}

const FILTERS = ["all", "draft", "pending", "active", "completed", "cancelled"] as const;
/** The same five words as the Events list: Live, Hidden, Draft, Over, Cancelled. */
type StatusWord = "live" | "hidden" | "drafts" | "over" | "cancelled";
const STATUS_LABEL: Record<StatusWord, string> = { live: "🟢 Live", hidden: "⏸ Hidden", drafts: "📝 Draft", over: "🏁 Over", cancelled: "✕ Cancelled" };
function statusWord(e: AdminEvent): StatusWord {
  if (e.status === "cancelled" || e.display_status === "cancelled") return "cancelled";
  if (new Date(e.ends_at).getTime() <= Date.now() || e.display_status === "completed") return "over";
  if (e.status === "draft" || e.status === "pending") return "drafts";
  return e.is_active === false ? "hidden" : "live";
}

export function AdminEvents({ goApprovals, dashboardScope, clearScope, eventId, selectEvent, goRequests, goPayments, createRequested, unassignedRequested, consumeShortcut }: { eventId: number | null; selectEvent: (id: number | null) => void; dashboardScope?: DashboardEventScope; clearScope: () => void; goApprovals: (req?: string) => void; goRequests?: (ref: string, id: number) => void; goPayments?: (ref: string, id: number) => void; createRequested?: boolean; unassignedRequested?: boolean; consumeShortcut?: () => void }) {
  const ev = useRpc<AdminEvent[]>("admin_events");
  const hs = useRpc<AdminHost[]>("admin_hosts");
  const call = useCall(); const { ask, ui } = useAsk(); const { reloadCustom, toast, adminById } = useApp() as ReturnType<typeof useApp> & { reloadCustom?: () => void };
  const [view, setView] = useState<"cards" | "list">("cards"); const [newTick, setNewTick] = useState(0);
  const [city, setCity] = useState(""); const [host, setHost] = useState("");
  // opened from Manage cities with ?city=<slug>: start filtered to that city
  useEffect(() => {
    const u = new URL(window.location.href); const c = u.searchParams.get("city");
    if (c) { setCity(c); u.searchParams.delete("city"); window.history.replaceState(window.history.state, "", u.toString()); }   // used once, so the tab is not stuck on it later
  }, []); const [st, setSt] = useState<(typeof FILTERS)[number]>("all"); const [qq, setQ] = useState("");
  const [edit, setEdit] = useState<{ qrReady?: boolean; mode: "new" | "draft" | "change" | "publish"; ev?: AdminEvent; f: EventFormValue } | null>(null);
  useEffect(()=>{
    if(createRequested){setView("cards");setErr(null);setEditorTarget(null);setEdit({mode:"new",f:blankEvent(CITIES.includes(CONFIG.defaultCity) ? CONFIG.defaultCity : CITIES[0] ?? "")});consumeShortcut?.();}
    else if(unassignedRequested){setView("list");setCity("");setHost("team");setSt("active");setQ("");consumeShortcut?.();}
  },[createRequested,unassignedRequested]); // eslint-disable-line react-hooks/exhaustive-deps
  const [rep, setRep] = useState<Repeat>({ days: [], weeks: 4 });
  useEffect(() => { if (edit?.mode !== "new") setRep({ days: [], weeks: 4 }); }, [edit?.mode]);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<AdminEvent | null>(null);
  const setOpen = (event: AdminEvent | null) => selectEvent(event?.id ?? null);
  const openNow = ev.data?.find((event) => event.id === eventId) ?? null;
  const hosts = hs.data ?? [];
  const extras = useEventExtras(ev.data ? ev.data.map((x) => x.id) : null, ev.data);
  const withX = (e: AdminEvent): AdminEvent => ({ ...e, ...(extras.get(e.id) ?? {}) });
  const auth = useAuth();
  const editLock = useRef(false);
  const [publishNote, setPublishNote] = useState("");
  const [editorTarget,setEditorTarget]=useState<string|null>(null);
  useEffect(()=>{if(!edit||!editorTarget)return;const t=setTimeout(()=>document.querySelector(`.event-editor-v6 [data-editor-section="${editorTarget}"]`)?.scrollIntoView({block:"start",behavior:"instant"}),150);return()=>clearTimeout(t);},[edit?.ev?.id,editorTarget]);
  function closeEditor(){if(saveLock.current)return;const prev=edit?.ev;setEdit(null);setEditorTarget(null);if(prev)setOpen(prev);}
  const [published, setPublished] = useState<{ title: string; ref: string } | null>(null);
  async function openEditor(e: AdminEvent, mode: "draft" | "change" | "publish", focus?:string) {
    if (!auth.client || editLock.current) return;
    editLock.current = true;
    try {
      const [{ data, error }, settings] = await Promise.all([
        auth.client.rpc("event_extras", { p_ids: [e.id] }),
        auth.client.rpc("event_signup_settings", { p_id: e.id }),
      ]);
      if (error) throw error;
      if (settings.error) throw settings.error;
      const detail = (data as EventExtras[] | null)?.find(x => x.id === e.id);
      if (!detail) throw new Error("Missing event details");
      const full = { ...e, ...detail, ...settings.data };
      const f = eventToForm(full);
      const problem = mode === "publish" ? validateEvent(f, { publish: true }) : null;
      setErr(problem); setPublishNote(""); setEditorTarget(focus??null);setOpen(null);
      setEdit({ mode: problem ? "draft" : mode, ev: full, f, qrReady: settings.data?.qr_ready === true });
    } catch { toast("Couldn’t load full event details. Please retry editing; nothing was changed."); }
    finally { editLock.current = false; }
  }


  const needsHost = (ev.data ?? []).filter(e => e.status === "approved" && e.display_status === "active" && !e.host_id && extras.get(e.id)?.is_active !== false && new Date(e.ends_at).getTime() > Date.now());
  const list = useMemo(() => (ev.data ?? []).filter((e) => (!city || e.city_slug === city) && (!host || String(e.host_id ?? "team") === host)
    && (st === "all" || (st === "active" ? e.display_status === "active" && extras.get(e.id)?.is_active !== false : e.display_status === st)) && (!qq || (e.title + " " + e.area + " " + (e.host_name ?? "")).toLowerCase().includes(qq.toLowerCase())))
    // date order: upcoming first (nearest on top), then past events (newest first)
    .sort((a, b) => { const now = Date.now(), pa = new Date(a.ends_at).getTime() < now, pb = new Date(b.ends_at).getTime() < now;
      return pa !== pb ? (pa ? 1 : -1) : (pa ? -1 : 1) * a.starts_at.localeCompare(b.starts_at); }), [ev.data, city, host, st, qq, extras]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f, (ev.data ?? []).filter((e) => f === "all" || (f === "active" ? e.display_status === "active" && extras.get(e.id)?.is_active !== false : e.display_status === f)).length])), [ev.data, extras]);
  const refresh = () => { ev.reload(); hs.reload(); reloadCustom?.(); };
  const refreshRef = useRef(refresh); refreshRef.current = refresh;
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") refreshRef.current(); };
    const t = setInterval(tick, 30_000); document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, []);

  const saveLock = useRef(false);
  async function save(submitAfter: boolean) {
    if (saveLock.current) return;
    if (document.querySelector('.adm-modal[data-open="true"] [data-cover-uploading="true"]')) { setErr("Wait for the cover upload to finish."); return; }
    saveLock.current = true;
    try { await saveEvent(submitAfter); }
    catch { setErr("Couldn’t confirm the save. Refresh the event status before retrying."); }
    finally { saveLock.current = false; setBusy(false); }
  }
  async function saveEvent(submitAfter: boolean) {
    if (!edit) return;
    if ((edit.mode === "new" || edit.f.city_slug !== edit.ev?.city_slug) && !CITIES.includes(edit.f.city_slug)) return setErr("Choose an active city.");
    const problem = validateEvent(edit.f, { original: edit.ev ? eventToForm(edit.ev as AdminEvent & Record<string, unknown>) : undefined, publish: submitAfter && edit.mode !== "change" }); if (problem) return setErr(problem);
    setErr(null); setBusy(true);
    const payload = formToPayload(edit.f);
    if (edit.mode === "change" && edit.ev) {
      const before = formToPayload(eventToForm(edit.ev)) as Record<string, unknown>;
      const diff = Object.fromEntries(Object.entries(payload).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k]) && !(k.endsWith("_at") && v && before[k] && new Date(v as string).getTime() === new Date(before[k] as string).getTime())));
      if (!Object.keys(diff).length) { setBusy(false); return setErr("Nothing changed yet."); }
      const note = await ask("Save change", ("price" in diff || "price_type" in diff) ? "Price change: existing paid bookings retain their payment amount. Review unpaid requests and refund implications before saving. Add a note (optional)." : "Why this change? (optional, for the Activity log)", { ok: "Save, live now" });
      if (note === null) return setBusy(false);
      const no = await call<string>("admin_submit_request", { p_entity: "event", p_action: "update", p_target: edit.ev.id, p_payload: diff, p_note: note }, "Saved ✓ Live now");
      setBusy(false); if (!no) return;
      setEdit(null); setOpen(edit.ev); refresh(); return;
    }
    // a new event repeated on several days (alarm-style): one draft per date, each published
    const more = edit.mode === "new" ? expandRepeat(edit.f, rep).slice(1) : [];
    if (more.length) {
      for (const g of more) { const p = validateEvent(g, { publish: submitAfter }); if (p) { setBusy(false); return setErr(`${g.starts.slice(0, 10)}: ${p}`); } }
      const note = submitAfter ? await ask(`Publish ${more.length + 1} dates`, "Note (optional, for the Activity log)", { ok: "Publish" }) : "";
      if (note === null) return setBusy(false);
      let sent = 0;
      for (const g of [edit.f, ...more]) {
        const did = await call<number>("admin_save_event_draft", { p_id: null, p_payload: formToPayload(g) }, undefined);
        if (!did) break;
        if (submitAfter) { const no = await call<string>("admin_submit_request", { p_entity: "event", p_action: "create", p_target: did, p_payload: null, p_note: note || `Repeat: ${more.length + 1} dates` }, undefined); if (!no) break; }
        sent++;
      }
      setBusy(false); toast(`${sent} of ${more.length + 1} dates ${submitAfter ? "live now" : "saved as drafts"} ✓`);
      setEdit(null); refresh(); return;
    }
    const stored = edit.ev;
    const sameCover = edit.mode === "publish" && stored &&
      (stored.image_url ?? "") === edit.f.image_url && (stored.event_type ?? "") === edit.f.event_type;
    const id = sameCover ? stored.id : await call<number>("admin_save_event_draft", {
      p_id: stored?.id ?? null, p_payload: payload,
    }, submitAfter ? undefined : "Draft saved ✓ (not live)");
    if (!id) return setBusy(false);
    if (submitAfter) {
      const note = edit.mode === "publish" ? publishNote : await ask("Publish", "Note (optional, for the Activity log)", { ok: "Publish" });
      if (note !== null) { const no = await call<string>("admin_submit_request", { p_entity: "event", p_action: "create", p_target: id, p_payload: null, p_note: note }, "Published ✓ Live now"); if (no) {
        if (auth.team?.is_super) setPublished({ title: edit.f.title, ref: stored?.plan_ref || customPlanId({ id, city_slug: edit.f.city_slug, starts_on: edit.f.starts.slice(0, 10) }) });
        setBusy(false); setEdit(null); refresh(); return;
      } }
    }
    setBusy(false); setEdit(null); refresh();
  }

  /** Hide / show one event (events with bookings are never hidden: the server refuses and says why). */
  async function showHide(e: AdminEvent) {
    const on = e.is_active === false;
    const reason = on ? "" : await ask(`Hide "${e.title}" from the site?`, "Why? (shown in the history)", { ok: "Hide" }); if (reason === null) return;
    const r = await call<{ changed: number[]; blocked: { booked: number; waiting: number }[] }>("admin_bulk_set_active", { p_ids: [e.id], p_active: on, p_reason: reason || null });
    refresh(); if (!r) return;
    if (r.blocked.length) toast(`⚠️ Not hidden: ${r.blocked[0].booked} booked, ${r.blocked[0].waiting} waiting. Cancel it with a reason instead.`);
    else if (r.changed.length) toast(on ? "Shown on the site ✓" : "Hidden from the site ✓");
  }
  async function act(e: AdminEvent, what: "cancel" | "discard") {
    if (what === "discard") { if (await call("admin_discard_draft", { p_id: e.id }, "Draft discarded")) refresh(); return; }
    if (what === "cancel") {
      const reason = await ask(`Cancel "${e.title}"?`, "Reason (guests may see it)", { required: true, ok: "Cancel event" }); if (!reason) return;
      const no = await call<string>("admin_submit_request", { p_entity: "event", p_action: "cancel", p_target: e.id, p_payload: { reason }, p_note: reason }, "Event cancelled ✓");
      if (no) refresh(); return;
    }
  }

  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {ev.error && <p role="alert">Couldn’t load events. <button type="button" onClick={ev.reload}>Retry</button></p>}
      {hs.error && <p role="alert">Couldn’t load hosts. <button type="button" onClick={hs.reload}>Retry</button></p>}
      {needsHost.length > 0 && <div className="adm-note" role="status"><b>{needsHost.length} upcoming/live events need a host.</b> Assign an approved host and confirm the venue and activity costs before attendance. <button className="btn btn-white btn-sm" onClick={() => {setView("list");setCity("");setHost("team");setSt("active");setQ("");}}>Review unassigned events</button></div>}
      {view === "list" && <button className="btn btn-white btn-sm" onClick={()=>setView("cards")}>Back to event library</button>}
      {view === "cards" ? <>
        <EventLibrary key={dashboardScope ? "dashboard" : "library"} dashboardScope={dashboardScope} clearScope={clearScope} mode="admin" events={ev.data ? ev.data.map(withX) : null} hosts={hosts} onChange={refresh} goApprovals={goApprovals} newTick={newTick} onOpen={(e) => setOpen(e)}
          onCreateNew={() => { setErr(null);setEditorTarget(null); setEdit({ mode: "new", f: blankEvent(CITIES.includes(city) ? city : CITIES.includes(CONFIG.defaultCity) ? CONFIG.defaultCity : CITIES[0] ?? "") }); }}
          onEdit={(e, m) => { void openEditor(e, m); }} />
        {!dashboardScope && <EventActivity />}
      </> : <>
      <div className="adm-bar">
        <button className="btn btn-sun btn-sm" onClick={() => { setView("cards"); setNewTick((n) => n + 1); }}>＋ New event</button>
        <input className="adm-search" placeholder="Search title, area, host…" value={qq} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={city} onChange={(e) => { setCity(e.target.value); setHost(""); }} aria-label="City"><option value="">All cities</option>{CITIES.map((c) => <option key={c} value={c}>{cityName(c)}</option>)}</select>
        <select className="select" value={host} onChange={(e) => setHost(e.target.value)} aria-label="Host"><option value="">All hosts</option><option value="team">Host not decided yet</option>
          {hosts.filter((h) => !city || h.city_slug === city).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        <button className="btn btn-white btn-sm" onClick={refresh}>↻</button>
      </div>
      <div className="adm-seg">{FILTERS.map((f) => <button key={f} className={st === f ? "on" : ""} onClick={() => setSt(f)}>{f === "all" ? "All" : f === "pending" ? "Pending" : f[0].toUpperCase() + f.slice(1)} <small>{ev.data ? counts[f] : "…"}</small></button>)}</div>
      {ev.error && <p className="form-msg err">{ev.error}</p>}
      {!ev.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !list.length ? <Empty>No events here yet. Tap <b>＋ New event</b> to start a draft.</Empty> : (
        <div className="tbl-wrap"><table className="adm-tbl">
          <thead><tr><th>Event</th><th>City · Host</th><th>When</th><th>Status</th><th>Seats</th><th /></tr></thead>
          <tbody>{list.map((e) => {
            const pct = Math.min(100, Math.round((e.confirmed / Math.max(1, e.seats)) * 100));
            return (
              <tr key={e.id}>
                <td><button className="adm-link" onClick={() => setOpen(e)}>{e.emoji} {e.title}</button>{e.pending_req && <><br /><button className="adm-link small" onClick={() => goApprovals(e.pending_req!)}>⏳ {e.pending_req}</button></>}</td>
                <td>{cityName(e.city_slug)}<br /><small className={e.host_id ? "muted" : "form-msg err"}>{e.host_name ?? "Host assignment pending"}</small></td>
                <td style={{ whiteSpace: "nowrap" }}>{fmtDT(e.starts_at)}<br /><small className="muted">to {fmtDT(e.ends_at)}</small></td>
                <td><Chip s={withX(e).is_active === false && e.display_status === "active" ? "inactive" : e.display_status} /></td>
                <td style={{ minWidth: 110 }}><div className="adm-occ"><div><i style={{ width: `${pct}%` }} /></div><small><b>{e.confirmed}/{e.seats}</b> · {e.pending} pending</small></div></td>
                <td><button className="adm-cta" onClick={() => setOpen(e)}>Open →</button>{["live","hidden"].includes(statusWord(withX(e))) && !e.pending_req && <QuickEventHost key={`${e.id}:${e.host_id ?? ""}`} event={e} hosts={hosts} onChanged={refresh}/>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}

      </>}
      <Modal open={!!published} onClose={() => setPublished(null)} title="Event is live">
        {published && <div className="adm-card">
          <span className="adm-chip">LIVE</span><h3>{published.title}</h3><p>Share the link with your group to see who’s coming.</p>
          <div className="acts"><CopyPlanLink planRef={published.ref} /><Link href={`/event/?id=${encodeURIComponent(published.ref)}`}>View event</Link></div>
        </div>}
      </Modal>
      <Modal open={!!openNow} onClose={() => setOpen(null)} wide title={openNow ? openNow.title : ""}>
        {openNow && (() => { const e = openNow; const pct = Math.min(100, Math.round((e.confirmed / Math.max(1, e.seats)) * 100)); return (
          <div className="event-manage-v7">
            <header className="event-manage-head">
              <div><span className={`ev-pill p-${statusWord(withX(e))}`}>{STATUS_LABEL[statusWord(withX(e))]}</span><h2>{e.emoji} {e.title}</h2><p>{e.area}, {cityName(e.city_slug)}</p><p>{fmtDT(e.starts_at)} – {fmtDT(e.ends_at)}</p></div>
              <div className="event-manage-price"><b>{e.price_type==="free"?"Free":`₹${e.price}`}</b><small>{e.price_type==="free"?"Booking fee":e.price_type}</small></div>
            </header>
            <div className="event-manage-metrics" aria-label="Booking summary">
              <div><b>{e.confirmed}/{e.seats}</b><small>Confirmed seats</small></div><div><b>{Math.max(0,e.seats-e.confirmed)}</b><small>Seats available</small></div><div><b>{e.pending}</b><small>Pending requests</small></div><div><b>{e.waitlisted}</b><small>Waiting list</small></div>
            </div>
            <div className="event-manage-progress" aria-label={`${e.confirmed} of ${e.seats} seats confirmed`}><i style={{width:`${pct}%`}}/></div>
            <nav className="event-manage-jump" aria-label="Event management sections">{[["setup","Event & host"],["bookings","Bookings"],["photos","Photos & sharing"],["settings","Settings"]].map(([key,label])=><button key={key} type="button" onClick={x=>x.currentTarget.closest(".event-manage-v7")?.querySelector(`[data-manage-section="${key}"]`)?.scrollIntoView({block:"start",behavior:"instant"})}>{label}</button>)}</nav>
            <section className="event-manage-panel" data-manage-section="setup">
              <h3>Event &amp; host</h3>
              <div className="event-manage-info"><div><small>Host</small><b>{e.host_name || "Not assigned"}</b></div><div><small>Booking closes</small><b>{fmtDT(e.booking_closes_at)}</b></div></div>
              {e.status==="approved" && new Date(e.ends_at).getTime()>Date.now() && <>
                <p className="event-manage-stage"><b>{!e.host_id?"Assign a host to get started":adminById(e.plan_ref)?.verified!==true?"Confirm venue and meeting details":"Ready to manage bookings"}</b><small>{!e.host_id || adminById(e.plan_ref)?.verified!==true?"Host and venue must be confirmed before seat approval.":"Host and venue are confirmed."}</small></p>
                {!e.pending_req && <QuickEventHost key={`${e.id}:${e.host_id??""}`} event={e} hosts={hosts} onChanged={refresh}/>}
                <p className="muted">Venue: {e.area}. {e.price_type==="free"?"₹0 is the booking fee; clarify any activity charges.":"Check inclusions and additional venue charges."}</p>
              </>}
              {e.pending_req && <button className="adm-req-link" onClick={()=>goApprovals(e.pending_req!)}>⏳ {e.pending_req} waiting for approval →</button>}
              <div className="acts">
                {e.status==="draft" && <><button onClick={()=>void openEditor(e,"draft")}>Edit</button><button className="ev-detail-primary" onClick={()=>void openEditor(e,"publish")}>Publish</button></>}
                {["live","hidden"].includes(statusWord(withX(e))) && !e.pending_req && <button className="ev-detail-primary" onClick={()=>void openEditor(e,"change")}>✏️ Edit event</button>}
                {e.status==="approved" && new Date(e.ends_at).getTime()>Date.now() && !e.pending_req && <button onClick={()=>void openEditor(e,"change","location")}>Confirm venue &amp; details</button>}
              </div>
            </section>
            <section className="event-manage-panel" data-manage-section="bookings">
              <h3>Bookings &amp; payments</h3>
              {e.status==="approved" ? <><div className="event-manage-action-grid">
                {goRequests && <button type="button" onClick={()=>goRequests(e.plan_ref,e.id)}><b>Seat requests ({e.pending})</b><small>Review or manage bookings</small><span aria-hidden="true">›</span></button>}
                {goPayments && <button type="button" onClick={()=>goPayments(e.plan_ref,e.id)}><b>Payments</b><small>Transactions and refunds</small><span aria-hidden="true">›</span></button>}
              </div>
              {statusWord(withX(e))==="live" && !e.pending_req && Date.now()<Math.min(new Date(e.starts_at).getTime(),new Date(e.booking_closes_at||e.starts_at).getTime()) && <CapacityAction key={e.plan_ref} planRef={e.plan_ref} capacity={e.seats} onChanged={refresh}/>}
              {e.display_status==="completed" && <CompletedEventSummary event={e}/>}</> : <p className="muted">Bookings become available after the event is published.</p>}
            </section>
            <section className="event-manage-panel" data-manage-section="photos">
              <h3>Photos &amp; sharing</h3>
              {["draft","approved"].includes(e.status) && new Date(e.ends_at).getTime()>Date.now() && <>
                <p className="muted">Cover image: shown on the event card. Preview photos: optional promotional images, not meetup memories.</p>
                {!e.pending_req && <button type="button" className="btn btn-white btn-sm" onClick={()=>void openEditor(e,e.status==="draft"?"draft":"change","cover")}>Edit cover image</button>}
                {auth.team?.is_super && <EventPreviewPhotos key={e.plan_ref} planRef={e.plan_ref} planId={e.id}/>}
              </>}
              {e.status==="approved" && new Date(e.ends_at).getTime()<=Date.now() && <><p className="muted">Event completed. Upload real meetup photos here.</p><EventPhotoAlbumButton planRef={e.plan_ref}/><DiaryUploader planRef={e.plan_ref} label="Add actual meetup photos"/><Link href={`/past/?diary=${e.plan_ref}`}>Photo diary</Link></>}
              {withX(e).is_active===true && <RegistrationPoster key={e.plan_ref} event={withX(e)}/>}
              {e.status!=="draft" && e.status!=="pending" && <div className="acts"><Link href={`/event/?id=${e.plan_ref}`}>View on site</Link><CopyPlanLink planRef={e.plan_ref}/></div>}
            </section>
            <section className="event-manage-panel" data-manage-section="settings">
              <h3>Visibility &amp; settings</h3>
              {auth.team?.is_super && e.status==="approved" && new Date(e.ends_at).getTime()>Date.now() && <PublicVenueEditor key={e.id} planId={e.id} eligible={adminById(e.plan_ref)?.verified===true && withX(e).audience==="mixed"} event={{ name:e.title,city:cityName(e.city_slug),category:e.category,categoryOther:e.category_other,active:withX(e).is_active===true,date:e.starts_at,end:e.ends_at,bookingCloses:e.booking_closes_at,description:e.blurb,price:e.price,priceType:e.price_type,seats:e.seats,confirmed:e.confirmed,pending:e.pending,waitlisted:e.waitlisted,ref:e.plan_ref }}/>}
              {e.cancel_reason && e.status==="cancelled" && <p className="muted">Cancelled: {e.cancel_reason}</p>}
              <div className="acts">
                {e.status==="draft" && <button className="ev-detail-danger" onClick={()=>{setOpen(null);act(e,"discard");}}>Discard</button>}
                {["live","hidden"].includes(statusWord(withX(e))) && !e.pending_req && <><button onClick={()=>{setOpen(null);showHide(withX(e));}}>{withX(e).is_active===false?"🟢 Show on the site":"⏸ Hide from the site"}</button><button className="ev-detail-danger" onClick={()=>{setOpen(null);act(e,"cancel");}}>✕ Cancel event</button></>}
                <button onClick={()=>{setOpen(null);setHist(e);}}>History</button>
              </div>
            </section>
          </div>); })()}
      </Modal>
      <Modal open={!!edit} onClose={closeEditor} wide title={edit?.mode === "publish" ? "Publish" : edit?.mode === "new" ? "New event (draft)" : edit?.mode === "draft" ? "Edit draft" : `Edit live event: ${edit?.ev?.title}`}>
        {edit && <div className="event-editor-v6">
          {edit.mode !== "publish" && <div className="event-editor-intro"><div><span>{edit.mode === "change" ? "Live event" : "Draft workspace"}</span><h2>{edit.f.title || "Create your meetup"}</h2><p>Fill in the essentials, choose a cover and publish when ready.</p></div><div className="event-editor-snapshot"><span>{cityName(edit.f.city_slug)}</span><b>{edit.f.seats || "—"} seats</b><span>{edit.f.price_type==="free"?"Free booking": "₹"+(edit.f.price||"0")}</span><span>{edit.f.host_id?"Host selected":"Host optional"}</span></div></div>}
          {edit.mode === "change" && <p className="adm-note">Saving changes the live event right away.</p>}
          {(edit.mode === "new" || edit.mode === "draft") && <p className="adm-note">Drafts are never shown on the website. Publish it when ready.</p>}
          {edit.mode !== "publish" && <nav className="event-editor-jump" aria-label="Event form sections">{[["basics","Basics & cover"],["location","Venue"],["schedule","Date & time"],["seats","Seats & price"],["description","Description"]].map(([key,label])=><button type="button" key={key} onClick={e=>e.currentTarget.closest(".event-editor-v6")?.querySelector(`[data-editor-section="${key}"]`)?.scrollIntoView({block:"start",behavior:"instant"})}>{label}</button>)}</nav>}
          <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>{edit.mode === "publish" ? <>
            <p><b>{edit.f.title}</b> · {cityName(edit.f.city_slug)}</p>
            <EventTypePicker city={edit.f.city_slug} searchable title={edit.f.title} category={edit.f.category} type={edit.f.event_type} image={edit.f.image_url}
              onChange={(patch) => setEdit({ ...edit, f: { ...edit.f, ...patch } })} />
            <div className="field"><label htmlFor="publish-note">Activity log note (optional)</label>
              <input id="publish-note" maxLength={500} value={publishNote} onChange={(event) => setPublishNote(event.target.value)} /></div>
          </> : <EventForm creating={edit.mode==="new"} value={edit.f} onChange={(f) => setEdit({ ...edit, f })} hosts={hosts} lockCity={edit.mode === "change"} editJoinMode={edit.mode !== "change"} />}</fieldset>
          {edit.ev?.plan_ref === "x1139-bhilwara-20261226" && auth.team?.is_super &&
            <><BollyTechPaymentQr key={edit.ev.id} configured={!!edit.qrReady}/><BollyTechInvitationQr key={"invite-"+edit.ev.id}/></>}
          {edit.mode === "new" && <details className="event-advanced"><summary>Repeat this event (optional)</summary><div className="adm-form"><RepeatPick value={rep} firstYmd={edit.f.starts.slice(0, 10)} onChange={setRep} /></div></details>}

          {err && <p className="form-msg err" role="alert">{err}</p>}
          <div className="adm-row-end admin-sticky-actions">
            <button className="btn btn-white btn-sm" disabled={busy} onClick={closeEditor}>Close</button>
            {(edit.mode === "draft" || edit.mode === "new") && <button className="btn btn-white btn-sm" disabled={busy} onClick={() => save(false)}>Save draft</button>}
            {<button className="btn btn-ink btn-sm" disabled={busy} onClick={() => save(true)}>{edit.mode === "publish" ? "Publish" : edit.mode === "change" ? "Save, live now" : "Save & publish"}</button>}
          </div>
        </div>}
      </Modal>
      <Modal open={!!hist} onClose={() => setHist(null)} wide title={`History: ${hist?.title ?? ""}`}>{hist && <EventHistory id={hist.id} />}</Modal>
      {ui}
    </motion.section>
  );
}

function QuickEventHost({event,hosts,onChanged}:{event:AdminEvent;hosts:AdminHost[];onChanged:()=>void}){
  const call=useCall();const lock=useRef(false);const [busy,setBusy]=useState(false);const [host,setHost]=useState(String(event.host_id??""));const [submitted,setSubmitted]=useState("");
  const options=hosts.filter(h=>h.status==="active" && h.city_slug===event.city_slug);
  async function save(){
    if(lock.current || !host || host===submitted || host===String(event.host_id??"") || !options.some(h=>String(h.id)===host))return;
    lock.current=true;setBusy(true);
    try{const result=await call<string>("admin_submit_request",{p_entity:"event",p_action:"update",p_target:event.id,p_payload:{host_id:Number(host)},p_note:"Assign host from event workspace"},"Host assignment saved");if(result){setSubmitted(host);onChanged();}}
    finally{lock.current=false;setBusy(false);}
  }
  return <div className="event-manage-host"><label>Assign or change host<select aria-label="Choose event host" className="select" value={host} disabled={busy} onChange={e=>setHost(e.target.value)}><option value="">Select active host</option>{event.host_id && !options.some(h=>h.id===event.host_id) && <option value={event.host_id}>{event.host_name??"Current host"}</option>}{options.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label><button type="button" className="btn btn-ink btn-sm" disabled={busy||!host||host===submitted||host===String(event.host_id??"")} onClick={()=>void save()}>{busy?"Saving…":host===submitted&&host?"Saved":"Save host"}</button>{!options.length && <small>No active hosts available in this city.</small>}</div>
}

/** Last few admin actions on events (who switched, rescheduled, assigned a host…). The full log is in the Activity tab. */

function CompletedEventSummary({ event }: { event: AdminEvent }) {
  const day = new Date(event.starts_at).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  const requests = useRpc<{ plan_ref: string; status: string; party_size: number }[]>(
    "admin_all_requests", { p_from: day, p_to: day },
  );
  const reviews = useRpc<{ review_count: number } | { review_count: number }[]>("plan_review_summary", { p_plan_ref: event.plan_ref });
  const checkedIn = requests.data?.filter(request => request.plan_ref === event.plan_ref && request.status === "attended")
    .reduce((total, request) => total + request.party_size, 0);
  const reviewCount = (Array.isArray(reviews.data) ? reviews.data[0] : reviews.data)?.review_count;
  if (checkedIn == null && reviewCount == null) return null;
  return <p className="adm-note"><b>Event recap</b>{checkedIn != null && ` · ${checkedIn} checked in`}{reviewCount != null && ` · ${reviewCount} reviews received`}</p>;
}

function EventActivity() {
  const a = useRpc<{ id: number; at: string; who: string | null; action: string; summary: string; details: Record<string, unknown> | null }[]>("admin_activity", { p_entity: "event", p_limit: 8 });
  const [expanded, setExpanded] = useState(false);
  const items = a.data ?? [];
  const visible = expanded ? items : items.slice(0, 3);
  const label = (action: string) => ({ created: "Created", draft: "Draft", updated: "Updated", approved: "Approved", published: "Published", activated: "Activated", deactivated: "Inactive", cancelled: "Cancelled", deleted: "Deleted", restored: "Restored", pending: "Pending" } as Record<string, string>)[action] ?? action.replace(/_/g, " ");
  const tone = (action: string) => ["deleted", "cancelled", "deactivated"].includes(action) ? "negative" : ["approved", "created", "published", "activated", "restored"].includes(action) ? "positive" : "neutral";
  return (
    <section className="ev-act ops-activity" aria-label="Recent event activity">
      <div className="ops-head"><div><h2>Recent event activity</h2><p>Latest changes to your events</p></div><button className="btn btn-white btn-sm" onClick={a.reload} disabled={a.loading} aria-label="Refresh activity">↻ Refresh</button></div>
      {a.error ? <p role="alert" className="form-msg err">Couldn’t load event activity. <button className="pill" onClick={a.reload}>Retry</button></p> : !a.data ? <div className="skeleton" style={{ minHeight: 80 }} /> : !items.length ? <Empty>No event activity yet.</Empty> : (
        <>
          <ol className="ops-timeline">{visible.map((r) => {
            const why = r.details && typeof r.details.reason === "string" ? r.details.reason : null;
            return <li key={r.id}><span className={"ops-activity-icon " + tone(r.action)} aria-hidden="true">{tone(r.action) === "positive" ? "✓" : tone(r.action) === "negative" ? "×" : "↻"}</span><div className="ops-activity-copy"><b>{r.summary}</b><small>{r.who ?? "System"} · {fmtDT(r.at)}</small>{why && <p><strong>Reason:</strong> {why}</p>}</div><span className={"ops-action-chip " + tone(r.action)}>{label(r.action)}</span></li>;
          })}</ol>
          {items.length > 3 && <button type="button" className="ops-more" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? "Show less activity" : "Show more activity (" + (items.length - 3) + ")"} {expanded ? "↑" : "↓"}</button>}
        </>
      )}
    </section>
  );
}

/** Who created, changed, switched, cancelled or deleted this event, what changed (old → new) and when. */
export function EventHistory({ id }: { id: number }) {
  const h = useRpc<{ at: string; who: string; action: string; summary: string; details: Record<string, unknown> }[]>("admin_event_history", { p_id: id });
  if (h.error) return <p className="form-msg err" role="alert">Couldn’t load event history. <button className="pill" onClick={h.reload}>Retry</button></p>;
  if (!h.data) return <div className="skeleton" style={{ minHeight: 120 }} />;
  if (!h.data.length) return <Empty>No history yet.</Empty>;
  return (
    <ol className="adm-timeline">{h.data.map((r, i) => (
      <li key={i}><span className={`dot a-${r.action}`} /><div><b>{r.summary}</b><small>{fmtDT(r.at)} · {r.who}</small>
        {["updated", "approved", "pending", "draft", "deleted", "restored"].includes(r.action) && <ChangedFields d={r.details} />}
        {typeof r.details?.reason === "string" && r.details.reason && <small className="muted">Reason: {r.details.reason}</small>}</div></li>
    ))}</ol>
  );
}
function ChangedFields({ d }: { d: Record<string, unknown> | null }) {
  if (!d) return null;
  const show = (v: unknown) => v === null || v === undefined || v === "" ? "empty" : typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? fmtDT(v) : typeof v === "object" ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 60);
  const rows = Object.entries(d).filter(([k, v]) => !["time_label", "end_label", "starts_on", "host_name", "updated_at"].includes(k) && v && typeof v === "object" && "new" in (v as object))
    .map(([k, v]) => { const x = v as { old: unknown; new: unknown }; return `${k.replace(/_/g, " ")}: ${show(x.old)} → ${show(x.new)}`; });
  if (!rows.length) return null;
  return <small className="muted" style={{ display: "block" }}>{rows.map((t, i) => <span key={i} style={{ display: "block" }}>{t}</span>)}</small>;
}


