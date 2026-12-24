"use client";
// Admin tab: door check-in (QR scanner + guest list).
// The database checks every permission again.
import { Pager, usePaged } from "../admin/shared";
import { AnimatePresence, motion } from "framer-motion";
import jsQR from "jsqr";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useLiveRefresh } from "../plans";
import { useAuth } from "../AuthProvider";
import { burst, buzz } from "../fx";
import { cityName } from "@/lib/events";
import { type MeetEvent, eventUrl, relDay } from "@/lib/events";


/* ======================= Door check-in ======================= */
type G = { request_id: number; display_name: string; full_name: string | null; avatar_url: string | null; phone: string | null; status: string; party_size: number };
type AttendanceGuest = Pick<G, "request_id" | "display_name" | "full_name" | "party_size"> & {
  response: "going" | "no_reply" | "cancelled";
};
type Hit = { kind: "ok" | "again" | "bad"; title: string; sub?: string; avatar?: string | null };

/** Door: scan any pass (the database works out which plan it belongs to); tap a plan chip for its guest list. */
export function AdminCheckIn({ plans, guestsFn = "admin_plan_queue", delegated = false }: { plans: MeetEvent[]; guestsFn?: "admin_plan_queue" | "host_guest_list"; delegated?: boolean }) {
  const auth = useAuth();
  const { toast, today } = useApp();
  // the plan happening nearest to now first
  const sorted = useMemo(() => [...plans].sort((a, b) => Math.abs(a.day) - Math.abs(b.day) || a.date.getTime() - b.date.getTime()), [plans]);
  const [plan, setPlan] = useState(sorted[0]?.id ?? "");
  const [lists, setLists] = useState<Record<string, G[]>>({});
  const [listErrors,setListErrors] = useState<Record<string,boolean>>({});
  const [attendance, setAttendance] = useState<Record<string, AttendanceGuest[] | null>>({});
  const [sure, setSure] = useState<Record<string, Set<number>>>({});
  const [scan, setScan] = useState(false);
  const [focusScan,setFocusScan]=useState(false);
  const [hit, setHit] = useState<Hit | null>(null);
  const [code, setCode] = useState("");
  useEffect(() => { if (!plan && sorted[0]) setPlan(sorted[0].id); }, [sorted, plan]);

  const requests = useRef(new Map<string, number>());
  const loadOne = useCallback(async (ref: string) => {
    if (!auth.client) return;
    const sequence = (requests.current.get(ref) ?? 0) + 1;
    requests.current.set(ref, sequence);
    const { data, error } = await auth.client.rpc(guestsFn, { p_plan_ref: ref }).then(r=>r,()=>({data:null,error:true}));
    if (requests.current.get(ref) !== sequence) return;
    setListErrors(l=>({...l,[ref]:!!error}));
    if(error)return;
    const [rc, pilot] = delegated ? [{ data: null, error: null }, { data: null }] : await Promise.all([
      auth.client.rpc("plan_reconfirmed", { p_plan_ref: ref }),
      auth.client.rpc("plan_attendance_pilot", { p_plan_ref: ref }),
    ]);
    if (requests.current.get(ref) !== sequence) return;
    const responses = Array.isArray(pilot.data) ? pilot.data as AttendanceGuest[] : null;
    const cancelled = new Set(responses?.filter(row => row.response === "cancelled").map(row => row.request_id));
    setLists((l) => ({ ...l, [ref]: (data as G[]).filter((g) =>
      (g.status === "approved" || g.status === "attended") && !cancelled.has(g.request_id)) }));
    if (!rc.error) setSure((s) => ({ ...s, [ref]: new Set(((rc.data ?? []) as { request_id: number }[]).map((x) => x.request_id)) }));
    setAttendance((s) => ({ ...s, [ref]: responses }));
  }, [auth.client, guestsFn, delegated]);
  const loadAll = useCallback(() => { sorted.forEach((p) => loadOne(p.id)); }, [sorted, loadOne]);
  useEffect(() => { loadAll(); }, [loadAll]);

  const refreshSelected = useCallback(() => { if (plan) void loadOne(plan); }, [plan, loadOne]);
  useLiveRefresh(refreshSelected, 15000);
  useEffect(() => {
    const sb = auth.client;
    if (!sb || !plan) return;
    const channel = sb.channel("door-list-" + plan)
      .on("postgres_changes", { event: "*", schema: "public", table: "plan_requests", filter: "plan_ref=eq." + plan }, refreshSelected)
      .subscribe();
    return () => { void sb.removeChannel(channel); };
  }, [auth.client, plan, refreshSelected]);

  const checkIn = useCallback(async (id: number, undo = false, ref: string | null = null) => {
    if (!auth.client) return;
    const { data, error } = await auth.client.rpc("admin_check_in", { p_request_id: id, p_plan_ref: ref, p_undo: undo });
    if (error) { if (ref) void loadOne(ref); setHit({ kind: "bad", title: "Can't let in", sub: error.message }); buzz(300); return; }
    const r = (data as { display_name: string; party_size: number; already: boolean; avatar_url: string | null; plan_ref: string }[])[0];
    const p = plans.find((x) => x.id === r.plan_ref);
    if (undo) { toast(`${r.display_name} un-checked`); loadOne(r.plan_ref); return; }
    setPlan(r.plan_ref);
    setHit(r.already ? { kind: "again", title: `${r.display_name} is already in`, sub: `${p?.title ?? r.plan_ref} · scanned before. Same pass twice?`, avatar: r.avatar_url }
      : { kind: "ok", title: `${r.display_name}${r.party_size > 1 ? ` +${r.party_size - 1}` : ""}`, sub: `Checked in ✓ ${p ? p.title : ""}`, avatar: r.avatar_url });
    if (!r.already) { buzz(60); burst(innerWidth / 2, innerHeight / 2, ["✅", "🎉", "✨"], 14); } else buzz(200);
    loadOne(r.plan_ref);
  }, [auth.client, toast, loadOne, plans]);

  const onCode = useCallback(async (text: string) => {
    const token = /^MINGLOS-V2:([0-9a-f-]{36})$/i.exec(text.trim())?.[1];
    if (!token || !auth.client) {
      setHit({ kind: "bad", title: "Refresh the guest’s pass", sub: "For an older pass, verify the guest using the list." });
      return;
    }
    const { data, error } = await auth.client.rpc("resolve_door_token", { p_token: token });
    if (error || !data) {
      setHit({ kind: "bad", title: "Pass could not be verified", sub: "Refresh the pass or check the guest list." });
      return;
    }
    await checkIn(Number(data), false, guestsFn==="host_guest_list" && plans.length===1 ? plans[0].id : null);
  }, [auth.client, checkIn, guestsFn, plans]);

  // keep the chosen plan's chip in view (arrows, scans, taps)
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = chipsRef.current; const el = row?.querySelector<HTMLElement>(`[data-id="${CSS.escape(plan)}"]`);
    if (row && el) row.scrollTo({ left: el.offsetLeft - row.offsetLeft - 16, behavior: "smooth" });
  }, [plan]);
  const guests = lists[plan] ?? null;
  const responses = attendance[plan];
  const responseByRequest = new Map(responses?.map((row) => [row.request_id, row.response]));
  const cancelled = responses?.filter((row) => row.response === "cancelled") ?? [];
  const responseSeats = (response: AttendanceGuest["response"]) =>
    responses?.reduce((total, row) => total + (row.response === response ? row.party_size : 0), 0) ?? 0;
  const tally = (ref: string) => { const g = lists[ref] ?? []; return [g.filter((x) => x.status === "attended").reduce((s, x) => s + x.party_size, 0), g.reduce((s, x) => s + x.party_size, 0)]; };
  const [inCount, total] = tally(plan);
  const sel = plans.find((p) => p.id === plan);

  // at the door you want: this city, today, plans that actually have guests. Everything else is one tap away.
  const cities = useMemo(() => [...new Set(sorted.map((p) => p.city))], [sorted]);
  const days = useMemo(() => [-1, 0, 1].filter((d) => sorted.some((p) => p.day === d)), [sorted]);
  const [cityF, setCityF] = useState<string>("all");
  const [dayF, setDayF] = useState<number | null>(null);
  const [showEmpty, setShowEmpty] = useState(guestsFn==="host_guest_list" && plans.length===1);
  const [gq, setGq] = useState("");   // find a guest by name or pass number
  useEffect(() => { if (dayF === null && days.length) setDayF(days.includes(0) ? 0 : days[0]); }, [days, dayF]);
  const inView = sorted.filter((p) => (cityF === "all" || p.city === cityF) && (dayF === null || p.day === dayF));
  const isEmpty = (ref: string) => !!lists[ref] && tally(ref)[1] === 0 && !attendance[ref]?.length;
  const emptyN = inView.filter((p) => isEmpty(p.id)).length;
  const shown = (showEmpty ? inView : inView.filter((p) => !isEmpty(p.id))).sort((a, b) => tally(b.id)[1] - tally(a.id)[1]);
  const shownKey = shown.map((p) => p.id).join(",");
  // keep the selected plan inside what's on screen (a scan can still jump to any plan)
  useEffect(() => { if (shown.length && !shown.some((p) => p.id === plan) && !hit) setPlan(shown[0].id); }, [shownKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // a scanned pass can belong to a plan outside the filters: bring that plan on screen
  useEffect(() => {
    if (!hit || hit.kind === "bad") return;
    const p = sorted.find((x) => x.id === plan); if (!p) return;
    if (cityF !== "all" && p.city !== cityF) setCityF(p.city);
    if (dayF !== p.day) setDayF(p.day);
  }, [hit]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayName = (d: number) => (d === 0 ? "Today" : d === 1 ? "Tomorrow" : "Yesterday");

  // auto-hide a result after a few seconds so the next guest can be scanned
  useEffect(() => { if (!hit || hit.kind === "bad") return; const t = setTimeout(() => setHit(null), 3500); return () => clearTimeout(t); }, [hit]);

  const [guestStatus,setGuestStatus]=useState("all");
  const matches=(guests ?? []).filter(g=>(guestStatus==="all" || (guestStatus==="in" ? g.status==="attended" : g.status!=="attended")) && (!gq || (gq.startsWith("#") ? g.request_id === Number(gq.slice(1)) : `${g.full_name ?? ""} ${g.display_name ?? ""} ${String(g.request_id).padStart(5,"0")} ${g.phone ?? ""}`.toLowerCase().includes(gq.toLowerCase())))).sort((a,b)=>Number(a.status==="attended")-Number(b.status==="attended"));
  const guestPg=usePaged(matches);
  useEffect(()=>guestPg.setPage(1),[plan,gq,guestStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`ci${focusScan&&scan?" hs-scan-focus":""}`}>
      {!plans.length ? <div className="setup-note">No plans yesterday, today or tomorrow in your cities.</div> : <>
        <motion.button whileTap={{ scale: 0.97 }} className={`ci-scan-btn ${scan ? "on" : ""}`} onClick={() => { setScan((s) => !s); setHit(null); }}>
          {scan ? "■ Stop camera" : "📷 Scan door passes"}<small>{scan ? "Point at the QR. Only authorized passes can be checked in." : "Scan a pass or find the guest manually"}</small>
        </motion.button>
        {scan && <><button type="button" className="btn btn-white btn-sm" onClick={()=>setFocusScan(v=>!v)}>{focusScan?"Exit focus mode":"Focus scanner"}</button><Scanner onCode={onCode} paused={!!hit} /></>}
        <AnimatePresence>
          {hit && (
            <motion.button key={hit.title} className={`ci-hit ${hit.kind}`} onClick={() => setHit(null)} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {hit.avatar ? <img src={hit.avatar} alt="" /> : <span className="ci-ic">{hit.kind === "ok" ? "✅" : hit.kind === "again" ? "⚠️" : "⛔"}</span>}
              <span><b>{hit.title}</b><small>{hit.sub}</small><small className="muted">Tap to scan the next one</small></span>
            </motion.button>
          )}
        </AnimatePresence>
        <form className="ci-manual" onSubmit={(e) => { e.preventDefault(); if (/^#?[0-9]+$/.test(code.trim())) { const id=Number(code.trim().replace(/^#/, "")); const found=sorted.find(p => lists[p.id]?.some(g => g.request_id === id)); if(found){setCityF(found.city);setDayF(found.day);setPlan(found.id);setHit(null);setGuestStatus("all");setGq("#"+String(id));toast("Verify the guest before tapping Check in");}else{setHit({kind:"bad",title:"Guest not found in loaded plans",sub:"Refresh the lists or verify the pass with the guest."});loadAll();} } else setHit({ kind: "bad", title: "Enter a pass number", sub: "For example, 00123. You can also scan the pass with your camera." }); setCode(""); }}>
          <span className="ci-hash" aria-hidden="true">#</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder="Pass number" aria-label="Pass number, for example 00123" />
          <motion.button whileTap={{ scale: 0.95 }} className="ci-go" type="submit">Find guest</motion.button>
        </form>

        <div className="ci-filters">
          {cities.length > 1 && <div className="ci-seg" role="radiogroup" aria-label="City">
            {["all", ...cities].map((c) => { const on = cityF === c; return (
              <button key={c} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => setCityF(c)}>
                {on && <motion.span layoutId="ci-city" className="bg" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <span className="tx">{c === "all" ? "All" : cityName(c)}</span></button>); })}
          </div>}
          {days.length > 1 && <div className="ci-seg" role="radiogroup" aria-label="Day">
            {days.map((d) => { const on = dayF === d; return (
              <button key={d} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => setDayF(d)}>
                {on && <motion.span layoutId="ci-day" className="bg" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <span className="tx">{dayName(d)}</span></button>); })}
          </div>}
        </div>

        <div className="ci-plans-head">
          <b>{shown.length ? `${shown.length} plan${shown.length === 1 ? "" : "s"} with guests` : "No guests booked here"}</b>
          {shown.length > 0 && (() => { const t = shown.reduce((acc, p) => { const [a, b] = tally(p.id); return [acc[0] + a, acc[1] + b]; }, [0, 0]); return <span className="muted" style={{ fontSize: 13 }}>{t[0]} of {t[1]} guests in</span>; })()}
          {emptyN > 0 && <button type="button" className="ci-more" onClick={() => setShowEmpty((s) => !s)}>{showEmpty ? "Hide empty" : `+${emptyN} without guests`}</button>}
        </div>
        {shown.length > 0 && <div className="ci-plans" role="tablist" aria-label="Plans at the door" ref={chipsRef}>
          {shown.map((p) => { const [a, b] = tally(p.id); const on = p.id === plan; return (
            <motion.button layout key={p.id} data-id={p.id} role="tab" aria-selected={on} className={`${on ? "on" : ""}${lists[p.id] && !b ? " empty" : ""}`} onClick={() => setPlan(p.id)} whileTap={{ scale: 0.96 }}>
              <b>{p.title.split(" · ")[0]}</b>
              <small>{p.time}{cityF === "all" ? ` · ${cityName(p.city)}` : p.area ? ` · ${p.area}` : ""}</small>
              <span className="ci-chipbar"><i style={{ width: b ? `${(a / b) * 100}%` : 0 }} /></span>
              <span className="n">{lists[p.id] ? (b ? `${a}/${b} in` : "No guests") : "…"}</span>
            </motion.button>); })}
        </div>}

        {sel && shown.some((p) => p.id === sel.id) && <div className="ci-panel">
          <div className="ci-panel-top">
            <span className="grow"><b>{sel.title.split(" · ")[0]}</b><small>{relDay(sel.date, today)} · {sel.time} · {sel.area ? `${sel.area}, ` : ""}{cityName(sel.city)}</small></span>
            <Link className="ci-open" href={eventUrl(sel)} aria-label="Open plan page">↗</Link>
          </div>
          {total > 0 && <div className="ci-meter" aria-label={`${inCount} of ${total} guests checked in`}>
            <b>{inCount}</b><span>of {total} in</span><small>{total - inCount ? `${total - inCount} to go` : "Everyone's in 🎉"}</small>
            <i><motion.em animate={{ width: `${(inCount / total) * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} /></i>
          </div>}
          {responses && <p aria-label="Attendance responses by seat">
            {responseSeats("going")} I’m in · {responseSeats("no_reply")} No reply · {responseSeats("cancelled")} Cancelled
          </p>}
          {!!cancelled.length && <details>
            <summary>Cancelled bookings</summary>
            <ul>{cancelled.map((row) => <li key={row.request_id}>{row.full_name || row.display_name} · #{row.request_id} · {row.party_size} {row.party_size === 1 ? "seat" : "seats"}</li>)}</ul>
          </details>}
        </div>}
        {(sel && shown.some((p) => p.id === sel.id)) && !!guests?.length && <div className="v3-door-filter"><input className="adm-search ci-find" placeholder={delegated ? "Find by name or pass #" : "Find a guest: name, phone or pass #"} value={gq} onChange={(e) => setGq(e.target.value)} aria-label="Find a guest" /><select className="select" aria-label="Check-in status" value={guestStatus} onChange={e=>setGuestStatus(e.target.value)}><option value="all">All guests</option><option value="waiting">Not checked in</option><option value="in">Checked in</option></select></div>}
        {(sel && shown.some((p) => p.id === sel.id)) && <div className="ci-list">
          {listErrors[plan] ? <p role="alert">Could not refresh guest list. <button className="pill" onClick={()=>loadOne(plan)}>Retry</button></p> : !guests ? <div className="skeleton" style={{ minHeight: 80 }} /> : !guests.length ? <div className="ci-empty"><span aria-hidden="true">🪑</span><b>No confirmed guests yet</b><small>{guestsFn==="host_guest_list" ? "Confirmed guests will appear here after the team approves their booking." : "Approve requests in Seat requests and they show up here."}</small></div> : !matches.length ? <div className="ci-empty">No matching guests.</div> : guestPg.items.map((g) => {
            const inn = g.status === "attended";
            return (
              <div key={g.request_id} className={`ci-row ${inn ? "in" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {g.avatar_url ? <img src={g.avatar_url} alt="" /> : <span className="ph">{(g.display_name || "?")[0]}</span>}
                <span className="ci-name"><b>{g.full_name || g.display_name}{g.party_size > 1 ? ` +${g.party_size - 1}` : ""}</b><small>#{String(g.request_id).padStart(5, "0")}{g.phone ? ` · ${g.phone}` : ""}{responseByRequest.get(g.request_id) === "no_reply" ? " · No reply" : responseByRequest.get(g.request_id) === "going" && !inn ? " · I’m in" : sure[plan]?.has(g.request_id) ? " · ✅ said I'm in" : ""}</small></span>
                {inn ? delegated ? <span className="pill on">✓ In</span> : <button className="pill on" onClick={() => checkIn(g.request_id, true, plan)} title="Undo">✓ In</button>
                  : <button className="pill" onClick={() => checkIn(g.request_id, false, plan)}>Check in</button>}
              </div>
            );
          })}<Pager pg={guestPg}/>
        </div>}
      </>}
    </motion.section>
  );
}

/** Rear camera + jsQR. Works in any modern phone browser over https. */
function Scanner({ onCode, paused }: { onCode: (t: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const last = useRef({ t: "", at: 0 });
  const cb = useRef(onCode); cb.current = onCode;
  const pausedRef = useRef(paused); pausedRef.current = paused;
  useEffect(() => {
    let stream: MediaStream | null = null; let raf = 0; let alive = true;
    const canvas = document.createElement("canvas"); const ctx = canvas.getContext("2d", { willReadFrequently: true });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        if (!alive || !video.current) return;
        video.current.srcObject = stream; await video.current.play();
        let tick = 0;
        const loop = () => {
          if (!alive) return;
          raf = requestAnimationFrame(loop);
          if (++tick % 6 || pausedRef.current) return;           // ~10 scans a second
          const v = video.current; if (!v || !ctx || v.readyState < 2) return;
          const s = Math.min(v.videoWidth, v.videoHeight), w = Math.min(640, s);
          canvas.width = w; canvas.height = w;
          ctx.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, w, w);
          const q = jsQR(ctx.getImageData(0, 0, w, w).data, w, w, { inversionAttempts: "dontInvert" });
          if (q?.data && (q.data !== last.current.t || Date.now() - last.current.at > 4000)) { last.current = { t: q.data, at: Date.now() }; cb.current(q.data); }
        };
        loop();
      } catch (e) { setErr((e as Error).name === "NotAllowedError" ? "Camera permission was refused. Allow the camera in the browser settings, or type pass numbers below." : "Couldn't open the camera on this device. Type pass numbers below."); }
    })();
    return () => { alive = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  if (err) return <div className="setup-note">{err}</div>;
  return (
    <div className="ci-cam">
      <video ref={video} playsInline muted />
      <span className="ci-frame" aria-hidden="true" /><span className="ci-laser" aria-hidden="true" />
      <small>Point at the QR on the guest&apos;s door pass</small>
    </div>
  );
}
