"use client";
// Pieces shared by Your plans, the event page and the door pass:
// my seat requests from the database, the door pass with its QR code,
// the calendar button and the bring-a-friend invite.
import { motion } from "framer-motion";
import { useCallback, useEffect, useState, useRef } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { burstFrom, buzz } from "./fx";
import { noteInvite } from "./xp";
import { CONFIG } from "@/lib/config";
import { type MeetEvent, cityName, downloadCalendar, fmtDay } from "@/lib/events";
import { BOLLYTECH_REF, loadBollytechClosedIds } from "@/lib/booking-cancellation";
import { eventShareContent, copyShareText, shareEventText, whatsappShareLink } from "@/lib/event-sharing";

export type ReqStatus = "pending" | "approved" | "waitlisted" | "declined" | "cancelled" | "attended";
export type MyRequest = { id: number; plan_ref: string; status: ReqStatus; party_size: number; is_complimentary?: boolean; bollytech_tier_closed?:boolean; bollytech_closure_unknown?:boolean; checked_in_at?: string | null; created_at: string; decided_at: string | null; paid_at?: string | null; paid_amount?: number | null; refund_status?: string | null; reconfirmed_at?: string | null; auto_closed_at?: string | null };

/** All my seat requests (newest first). null while loading or when logged out. */
/** Re-run `load` when the tab comes back into view and every 20 s while it's visible,
 *  so a seat the team just approved shows up without a page reload. */
export function useLiveRefresh(load: () => void, everyMs = 20000) {
  useEffect(() => {
    let last=0;
    const onShow = () => { const now=Date.now(); if (!document.hidden && now-last>750) {last=now;load();} };
    document.addEventListener("visibilitychange", onShow); window.addEventListener("focus", onShow);
    const t = setInterval(onShow, everyMs);
    return () => { document.removeEventListener("visibilitychange", onShow); window.removeEventListener("focus", onShow); clearInterval(t); };
  }, [load, everyMs]);
}

/** Re-run `load` the moment one of my seat requests changes (approved, checked in…). */
export function useSeatStream(load: () => void) {
  const auth = useAuth();
  const uid = auth.me?.id;
  const cb = useRef(load); cb.current = load;
  useEffect(() => {
    if (!auth.client || !uid) return;
    const ch = auth.client.channel(`seats-${uid}-${Math.random().toString(36).slice(2, 7)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "plan_requests", filter: `user_id=eq.${uid}` }, () => cb.current())
      .subscribe();
    return () => { auth.client?.removeChannel(ch); };
  }, [auth.client, uid]);
}

export function useMyRequests() {
  const auth = useAuth();
  const [owner, setOwner] = useState<string>();
  const [loadError, setLoadError] = useState(false);
  const sequence = useRef(0);
  const [rows, setRows] = useState<MyRequest[] | null>(null);
  const load = useCallback(() => {
    const seq = ++sequence.current;
    const uid = auth.me?.id;
    if (!auth.client || !auth.me) { setOwner(undefined); setRows(null); setLoadError(false); return; }
    Promise.resolve(auth.client.from("plan_requests").select("id,plan_ref,status,party_size,checked_in_at,created_at,decided_at,paid_at,paid_amount,refund_status,reconfirmed_at,auto_closed_at,is_complimentary").eq("user_id", auth.me.id).order("created_at", { ascending: false }).order("id", { ascending: false }))
      .then(async ({ data, error }) => {
        if (sequence.current !== seq) return;
        const list=(data as MyRequest[])??[];
        if(error)throw error;
        if(list.some(r=>r.plan_ref===BOLLYTECH_REF&&!r.is_complimentary)){
          try{
            const closed=await loadBollytechClosedIds(auth.client!);
            for(const r of list)if(r.plan_ref===BOLLYTECH_REF&&!r.is_complimentary)r.bollytech_tier_closed=closed.has(r.id);
          }catch{
            // A BollyTech-only projection failure must not hide unrelated bookings.
            for(const r of list)if(r.plan_ref===BOLLYTECH_REF&&!r.is_complimentary)r.bollytech_closure_unknown=true;
          }
        }
        if (sequence.current !== seq) return;
        setOwner(uid);setLoadError(false);setRows(list);
      }).catch(() => { if (sequence.current === seq) { setOwner(uid); setLoadError(true); setRows(null); } });
  }, [auth.client, auth.me]);
  useEffect(load, [load]);
  useLiveRefresh(load, 60000);
  useSeatStream(load);
  return { rows: owner === auth.me?.id ? rows : null, loadError: owner === auth.me?.id && loadError, reload: load, setRows };
}

/** An approved seat on a paid plan that hasn't been paid yet (waitlist promotions, older requests). */
export const needsPayment = (e: { price: number; priceType: string } | undefined, r: { status: string; is_complimentary?: boolean; bollytech_tier_closed?:boolean; bollytech_closure_unknown?:boolean; paid_at?: string | null } | null | undefined) =>
  !!e && !!r && !r.bollytech_tier_closed && !r.bollytech_closure_unknown && r.status === "approved" && !r.paid_at && !r.is_complimentary && e.priceType !== "free" && e.price > 0;

export const hasDoorPass = (e: { price: number; priceType: string } | undefined, r: { status: string; is_complimentary?: boolean; bollytech_tier_closed?:boolean; bollytech_closure_unknown?:boolean; paid_at?: string | null; refund_status?: string | null } | null | undefined) =>
  !!e && !!r && !r.bollytech_tier_closed && !r.bollytech_closure_unknown && ["approved", "attended"].includes(r.status) && !["refunded","pending","failed"].includes(r.refund_status ?? "") && (e.priceType === "free" || e.price === 0 || !!r.paid_at || !!r.is_complimentary);

/** Friendly words for every status, upcoming and past. */
export const STATUS_UI: Record<string, { label: string; tone: string; past?: string }> = {
  pending: { label: "On waitlist · Awaiting approval", tone: "#FFF2C7", past: "Not picked this time" },
  waitlisted: { label: "On the waitlist 🕒", tone: "#FFE9A8", past: "Not picked this time" },
  approved: { label: "You're in ✅", tone: "#C9F5E4", past: "Not checked in" },
  declined: { label: "Not this time", tone: "#FFE3EC", past: "Not picked this time" },
  attended: { label: "Checked in 🎉", tone: "#C9F5E4", past: "You went 🎉" },
};

export function DoorPass({ e, name, reqId, partySize = 1, used = false }: { e: MeetEvent; name: string; reqId: number; partySize?: number; used?: boolean }) {
  const [svg, setSvg] = useState<string | null>(null);
  const { client } = useAuth();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setSvg(null);
    async function generate() {
      if (!client) throw new Error();
      const { data, error } = await client.rpc("my_door_token", { p_id: reqId });
      if (error || !data) throw new Error();
      const { default: QRCode } = await import("qrcode");
      return QRCode.toString("MINGLOS-V2:" + data, { type: "svg", margin: 4, errorCorrectionLevel: "M", color: { dark: "#16122B", light: "#FFFFFF" } });
    }
    generate().then(v => { if (active) setSvg(v); }).catch(() => { if (active) setSvg(""); });
    return () => { active = false; };
  }, [client, reqId, e.id, retry]);
  return (
    <motion.div className="pass mg-ticket" initial={{ rotateX: 70, opacity: 0, y: 30 }} animate={{ rotateX: 0, opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 140, damping: 16 }}>
      <div className="pass-top">
        <span className="pass-eyebrow">Your door pass · show at entry</span>
        <b className="pass-title">{e.title}</b>
        <span className="pass-when"><span>{fmtDay(e.date)} · {e.time}</span><span>{[e.area, cityName(e.city)].filter(Boolean).join(", ")}</span></span>
        <small className="mg-holder">Pass holder</small><span className="pass-name">{name}{partySize > 1 ? <small> +{partySize - 1}</small> : null}</span>
        <span className="pass-em" aria-hidden="true">{e.emoji}</span>
      </div>
      <div className="pass-cut" aria-hidden="true" />
      <div className="pass-qr">
        {svg === "" ? <button onClick={() => setRetry(n => n + 1)}>Retry QR or ask the host to check the guest list</button> : svg ? <div className="qr" role="img" aria-label={`Door pass for ${name}`} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="qr skeleton" />}
        
        {used && <motion.span className="pass-stamp" initial={{ scale: 2.4, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: -14 }} transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.5 }}>Checked in ✓</motion.span>}
        <small>{used ? "From the group chat to real life. You’re checked in!" : "Turn your brightness up. Only your host scans this."}</small>
        <code>#{String(reqId).padStart(5, "0")}</code>
      </div>
    </motion.div>
  );
}

export function CalendarButton({ e, className = "btn btn-white btn-sm" }: { e: MeetEvent; className?: string }) {
  const { toast } = useApp();
  return <button type="button" className={className} onClick={() => { downloadCalendar(e); toast("📅 Calendar file downloaded"); buzz(); }}>📅 Add to calendar</button>;
}

export function InviteBox({ e }: { e?: MeetEvent }) {
  const { toast } = useApp();
  const [manual, setManual] = useState("");
  const { url, text } = e ? eventShareContent(e) : { url: CONFIG.siteUrl, text: `Come to a ${CONFIG.brand} plan with me:\n${CONFIG.siteUrl}` };
  const copy = async (el: Element, value: string, details = false) => {
    noteInvite();
    if (await copyShareText(value)) { setManual(""); toast(details ? "Event details and link copied" : "Link copied"); burstFrom(el, ["🔗", "✨"], 6); }
    else { setManual(value); toast("Select and copy the text below"); }
  };
  const share = async () => {
    noteInvite();
    const result = await shareEventText(text);
    if (result === "copied") { setManual(""); toast("Event details and link copied"); }
    if (result === "manual") { setManual(text); toast("Select and copy the text below"); }
  };
  return (
    <div className="invite">
      <span className="eyebrow" style={{ color: "var(--sun)" }}>Bring a friend</span>
      <h3>Plans are better <span className="serif">with your people.</span></h3>
      <p>Friends who join with your link sit at the same table when there&apos;s space.</p>
      <div className="invite-btns">
        <button className="btn btn-sun" onClick={share}>Invite friends ↗</button>
        <a className="btn btn-white" onClick={noteInvite} href={whatsappShareLink(text)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <button className="btn btn-white" onClick={(ev) => copy(ev.currentTarget, url)}>Copy link</button>
        <button className="btn btn-white" onClick={(ev) => copy(ev.currentTarget, text, true)}>Copy details</button>
      </div>
      {manual && <textarea aria-label="Copy share text manually" readOnly value={manual} onFocus={ev => ev.currentTarget.select()} rows={5} style={{ width: "100%", color: "#222", background: "#fff" }} />}
    </div>
  );
}

