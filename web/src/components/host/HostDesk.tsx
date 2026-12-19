"use client";
import { EventCoHosts, SharedHostEvents, useSharedHostEvents } from "./EventCoHosts";
import { CommunityChatLink } from "../chat/CommunityChatLink";
import { EventPhotoAlbumButton } from "../EventPhotoAlbums";
// Host desk (/host/ for approved hosts): propose events → the minglos team approves → live.
// Plus their events, seat numbers, guest list and the door scanner for their own plans.
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { hostEntryAction } from "@/lib/hostNavigation";
import CopyPlanLink from "../CopyPlanLink";
import RegistrationPoster from "../RegistrationPoster";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { burstFrom } from "../fx";
import { EventForm, type EventExtras, type EventFormValue, type Repeat, RepeatPick, blankEvent, defaultBookingClose, eventFormIssue, eventToForm, expandRepeat, formToPayload, useEventExtras, validateEvent } from "../admin/Events";
import { WhoComing } from "../EventBits";
import { DiaryUploader } from "../Diary";
import { EventLibrary } from "../EventLibrary";
import type { AdminEvent } from "../admin/Events";
import { usePlanCount } from "@/lib/eventMedia";
import { hostEventDisplayStatus, sortHostEvents } from "@/lib/hostEvents";
import { cityName } from "@/lib/events";

function WaitCount({ planRef }: { planRef: string }) {
  const c = usePlanCount(planRef, true, 15000);
  return c && c.waitlisted > 0 ? <> · <b>{c.waitlisted}</b> waiting</> : null;
}
import { Modal, fmtDT, statusLabel, toLocalInput } from "../admin/shared";
import { AdminCheckIn } from "../pages/AdminTeam";
import { HostPhoto } from "../Home";
import { HostProfileEdit } from "./HostProfileEdit";
import { HostSupport } from "./HostSupport";
import { HostGuests } from "./HostGuests";
import "./host-studio.css";

export type MyHost = { id: number; name: string; city_slug: string; bio: string; photo_url: string | null; status: string; avg_rating: number | null; reviews: number;
  /** only the host themself gets these (for Edit profile) */
  cover_preset?: number | null; gallery?: string[]; phone?: string | null; email?: string | null; instagram?: string | null };
const EVENT_STEPS = ["Details", "Place & time", "Tickets & description", "Review"];

type HE = {
  id: number; plan_ref: string; title: string; city_slug: string; category: string; starts_at: string; ends_at: string; booking_closes_at: string;
  area: string; price: number; price_type: string; seats: number; emoji: string; blurb: string; steps: string[]; tags: string[];
  status: string; display_status: string; confirmed: number; attended: number; pending: number;
  req_id: number | null; req_no: string | null; req_status: string | null; req_remark: string | null;
};

/** Loads the logged-in member's host profile (null = not a host, undefined = still loading). */
/** rev: bump it to load again (the /host/ page does when the application changes live). */
export function useMyHost(rev = 0) {
  const auth = useAuth();
  const account = auth.session?.user.id;
  const [result, setResult] = useState<{ account: string; host: MyHost | null | "error" }>();
  useEffect(() => {
    const client = auth.client;
    if (!auth.ready || !client || !account) return;
    let current = true;
    const save = (host: MyHost | null | "error") => {
      if (current) setResult({ account, host });
    };
    void client.rpc("my_host").then(
      ({ data, error }) => save(error ? "error" : (data as MyHost | null)),
      () => save("error"),
    );
    return () => { current = false; };
  }, [auth.ready, auth.client, account, rev]);
  if (!account) return null;
  return result?.account === account ? result.host : undefined;
}

export function HostDesk({ host: loaded }: { host: MyHost }) {
  const auth = useAuth(); const { toast, confirm, all, reloadCustom } = useApp();
  // the host's own edits show here at once (the page reloads the profile from the database later as usual)
  const [host, setHost] = useState(loaded);
  useEffect(() => setHost(loaded), [loaded]);
  const [editOpen, setEditOpen] = useState(false);
  const [rawEvents, setEvents] = useState<HE[] | null>(null);
  const [localDrafts, setLocalDrafts] = useState<Record<string, { id: number | null; f: EventFormValue; rep: Repeat; step?: number }>>({});
  const draftKey = `minglos:host-drafts:v1:${auth.session?.user.id ?? ""}:${host.id}`;
  useEffect(() => { try { setLocalDrafts(JSON.parse(localStorage.getItem(draftKey) ?? "{}")); } catch { setLocalDrafts({}); } }, [draftKey]);
  const writeDrafts = (next: typeof localDrafts) => { try { localStorage.setItem(draftKey, JSON.stringify(next)); setLocalDrafts(next); return true; } catch { return false; } };
  const clearDraft = (id: number | null) => { const key = String(id ?? "new"); if (localDrafts[key]) { const next = { ...localDrafts }; delete next[key]; if (!writeDrafts(next)) toast("Could not remove the saved device draft."); } };
  const resumedDraft = useRef<string | null>(null);
  const [form, setForm] = useState<{ id: number | null; f: EventFormValue } | null>(null);
  const [createMode, setCreateMode] = useState<"choose" | "copy" | null>(null);
  const [copyQuery, setCopyQuery] = useState("");
  const [copyBusy, setCopyBusy] = useState(false);
  const [fieldIssue, setFieldIssue] = useState<ReturnType<typeof eventFormIssue>>(null);
  const wizardRef = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [cohostEvent, setCohostEvent] = useState<HE | null>(null);
  const [doorRef, setDoorRef] = useState("");
  const [tab, setTab] = useState<"overview" | "events" | "templates" | "guests" | "door" | "help">("overview");
  const shared = useSharedHostEvents(tab === "events");
  const [guestRef, setGuestRef] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("smart");
  const [limit, setLimit] = useState(10);
  const [step, setStep] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [supportEvent, setSupportEvent] = useState("");
  const openCreate = () => { setCopyQuery(""); setErr(""); setCreateMode("choose"); };
  const openForm = (id: number | null, f: EventFormValue, initialStep = 0) => {
    resumedDraft.current = null;
    setCreateMode(null); setErr(""); setFieldIssue(null); setStep(initialStep);
    setDirty(id === null && !!f.title); setRep({ days: [], weeks: 4 }); setForm({ id, f });
  };
  useEffect(() => {
    if (!fieldIssue || !wizardRef.current) return;
    const field = wizardRef.current.querySelector<HTMLElement>('[aria-invalid="true"][aria-describedby="host-event-field-error"]');
    if (field) field.focus();
    else wizardRef.current.querySelector("#host-event-field-error")?.scrollIntoView({ block: "nearest" });
  }, [fieldIssue]);
  const closeForm = async () => { if (busy) return; if (dirty && !(await confirm({ title: "Discard unsaved changes?", body: "Your changes have not been saved.", ok: "Discard changes", cancel: "Keep editing" }))) return; setForm(null); };
  useEffect(() => { if (!dirty || !form) return; const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [dirty, form]);
  useEffect(() => setLimit(10), [filter, query, order]);
  const [rep, setRep] = useState<Repeat>({ days: [], weeks: 4 });
  const [newTick, setNewTick] = useState(0);
  const showTemplates = (fromDiscover = false) => {
    setCreateMode(null); setTab("templates");
    if (fromDiscover) setNewTick(n => n + 1);
  };
  const showMyEvents = () => { setTab("events"); setFilter("all"); setQuery(""); setLimit(10); };

  const [loadError, setLoadError] = useState(false);
  const saveLock = useRef(false);
  const sendingCards=useRef(new Set<number>());
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    if (!auth.client) return;
    const version = ++loadVersion.current;
    try {
    const { data, error } = await auth.client.rpc("host_my_events");
    if (version !== loadVersion.current) return;
    if (error || !Array.isArray(data)) { setLoadError(true); setEvents([]); return; }
    setLoadError(false);
    setEvents(data as HE[]);
    } catch { if (version === loadVersion.current) {setLoadError(true);setEvents([]);} }
  }, [auth.client]);
  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => { ++loadVersion.current; clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);
  const extras = useEventExtras(rawEvents ? rawEvents.map((x) => x.id) : null, rawEvents);
  const events = useMemo(() => rawEvents?.map(e => ({ ...e, display_status: hostEventDisplayStatus(e.display_status, extras.get(e.id)?.is_active) })) ?? null, [rawEvents, extras]);
  const formOf = (e: HE) => eventToForm({ ...e, ...(extras.get(e.id) ?? {}) });
  const editorLock = useRef(false);
  const fetchForm = async (e: HE) => {
    if (!auth.client) return null;
    try {
      const { data, error } = await auth.client.rpc("event_extras", { p_ids: [e.id] });
      const details = (data as EventExtras[] | null)?.find(x => x.id === e.id);
      if (error || !details) throw new Error("Missing details");
      return eventToForm({ ...e, ...details });
    } catch { toast("Couldn’t load full event details. Retry; nothing was changed."); return null; }
  };
  const editEvent = async (e: HE, copy = false) => {
    if (editorLock.current) return; editorLock.current = true;
    if (copy) setCopyBusy(true);
    try {
      const f = await fetchForm(e);
      if (!f) { if (copy) setErr("Couldn’t load this event. Try again."); return; }
      if (copy) {
        openForm(null, { ...f, city_slug: host.city_slug, starts: "", ends: "", closes: "", area: "", maps_url: "", address: "", landmark: "", meeting_point: "" });
      } else {
        let savedStep = 0;
        try { savedStep = Number(localStorage.getItem(`${draftKey}:step:${e.id}`) ?? "0"); } catch {}
        openForm(e.id, f, EVENT_STEPS[savedStep] ? savedStep : 0);
      }
    } finally { editorLock.current = false; if (copy) setCopyBusy(false); }
  };
  // Consume host menu deep links even when the desk is already mounted.
  const entry = useSearchParams();
  useEffect(() => {
    const u = new URL(window.location.href);
    const action = hostEntryAction(u.searchParams);
    if (!action) return;
    if (action === "create") {
      let discoveryTemplate = false;
      try { discoveryTemplate = !!sessionStorage.getItem("minglos-discover-create"); } catch {}
      if (discoveryTemplate) showTemplates(true);
      else openCreate();
    }
    else if (action === "profile") { setTab("overview"); setEditOpen(true); }
    else { setTab("overview"); }
    for (const key of ["new", "profile", "dashboard"]) u.searchParams.delete(key);
    window.history.replaceState(null, "", u.toString());
  }, [entry, host.city_slug]);

  const call = async <T,>(fn: string, args: Record<string, unknown>): Promise<T | undefined> => {
    try {
    const { data, error } = await auth.client!.rpc(fn, args);
    if (error) { toast("⚠️ " + error.message); return undefined; }
    return (data ?? true) as T;
    } catch { toast("Couldn’t reach the server. Please retry."); return undefined; }
  };

  const originalForm = () => {
    const saved = form?.id ? events?.find(event => event.id === form.id) : undefined;
    return saved ? formOf(saved) : undefined;
  };

  function goToStep(target: number) {
    if (!form || busy) return;
    setErr(""); setFieldIssue(null);
    if (target > step) {
      const original = originalForm();
      for (let index = 0; index < target; index++) {
        const issue = eventFormIssue(form.f, { original, publish: true }, index);
        if (issue) { setStep(issue.step); setFieldIssue(issue); return; }
      }
    }
    setStep(target);
  }

  async function save(send: boolean, ev: React.MouseEvent<HTMLButtonElement>) {
    if (!form || saveLock.current) return;
    const p = eventFormIssue(form.f, { original: originalForm(), publish: send });
    if (p && !send) {
      const key = String(form.id ?? "new");
      if (localDrafts[key] && resumedDraft.current !== key && !(await confirm({ title: "Replace saved device draft?", body: "The latest version will replace your earlier unfinished draft on this device.", ok: "Save latest", cancel: "Keep editing" }))) return;
      if (writeDrafts({ ...localDrafts, [key]: { ...form, rep, step } })) { setDirty(false); setForm(null); showMyEvents(); toast("Unfinished draft saved on this device. Resume it from My events."); }
      else setErr("Couldn’t save on this device. Keep editing or complete the required fields.");
      return;
    }
    if (p) { setErr(""); setFieldIssue(p); setStep(p.step); return; }
    saveLock.current = true;
    setErr(""); setBusy(true);
    try {
    const btn = ev.currentTarget;
    // a new event repeated on several days (alarm-style): one draft per date
    const dates = form.id ? [form.f] : expandRepeat(form.f, rep);
    if(dates.length>40){setErr("Choose at most 40 dates.");setStep(1);return;}
    if (dates.length > 1) {
      for (const g of dates) { const q = validateEvent(g, { publish: send }); if (q) { setBusy(false); return setErr(`${g.starts.slice(0, 10)}: ${q}`); } }
      let ok = 0, created = 0;
      for (const g of dates) {
        const did = await call<number>("host_save_event_draft", { p_id: null, p_payload: formToPayload(g) });
        if (!did) break;
        created++;
        if (send && !(await call<string>("host_submit_event", { p_id: did, p_note: null }))) break;
        ok++;
      }
      setBusy(false);
      if (created && ok < dates.length) { toast(`${ok} dates completed. Check My events for saved drafts before retrying.`); if (resumedDraft.current === String(form.id ?? "new")) clearDraft(form.id); setForm(null); showMyEvents(); setRep({ days: [], weeks: 4 }); await load(); return; }
      if (ok) { burstFrom(btn, ["🎉", "✨", "🙌"], 14); toast(`${ok} of ${dates.length} dates ${send ? "sent to the team" : "saved as drafts"} ✓`); if (resumedDraft.current === String(form.id ?? "new")) clearDraft(form.id); setForm(null); showMyEvents(); if (send) setFilter("pending"); setRep({ days: [], weeks: 4 }); load(); }
      return;
    }
    const id = await call<number>("host_save_event_draft", { p_id: form.id, p_payload: formToPayload(form.f) });
    if (id) { if (resumedDraft.current === String(form.id ?? "new")) clearDraft(form.id); setForm({ id, f: form.f }); setDirty(false); }
    if (id && send) {
      const no = await call<string>("host_submit_event", { p_id: id, p_note: null });
      if (!no) { await load(); return; }
      if (no) { burstFrom(btn, ["🎉", "✨", "🙌"], 14); toast(`Sent to the team ✓ (${no}) You'll see their answer here`); }
    } else if (id) {
      try { localStorage.setItem(`${draftKey}:step:${id}`, String(step)); } catch {}
      toast("Draft saved ✓ (not public yet)");
    }
    setBusy(false);
    if (id) {
      setForm(null);
      if (send || !form.id || tab === "templates") showMyEvents();
      if (send) setFilter("pending");
      load();
    }
    } catch { setErr("Couldn’t save. Please retry."); } finally { saveLock.current = false; setBusy(false); }
  }
  async function send(e: HE) {
    if(sendingCards.current.has(e.id))return; sendingCards.current.add(e.id);
    try { const f = await fetchForm(e); if (!f) return; const p = eventFormIssue(f, { publish: true }); if (p) { openForm(e.id, f, p.step); setFieldIssue(p); return; } const no = await call<string>("host_submit_event", { p_id: e.id, p_note: null });
    if (no) { toast(`Sent to the team ✓ (${no})`); await load(); } } finally { sendingCards.current.delete(e.id); }
  }
  async function withdraw(e: HE) {
    if (!(await confirm({ title: "Take it back?", body: `"${e.title}" goes back to your drafts so you can change it.`, ok: "Withdraw" }))) return;
    if (await call("host_withdraw_event", { p_id: e.id })) { toast("Back in your drafts ✓"); load(); }
  }
  async function discard(e: HE) {
    if (!(await confirm({ title: "Delete this draft?", body: e.title, danger: true, ok: "Delete draft", cancel: "Keep it" }))) return;
    if (await call("host_discard_draft", { p_id: e.id })) { toast("Draft deleted"); load(); }
  }

  const now = Date.now();
  const pastForCopy = (events ?? [])
    .filter(event => event.status === "approved" && Date.parse(event.ends_at) <= now
      && `${event.title} ${event.area}`.toLowerCase().includes(copyQuery.trim().toLowerCase()))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const draftDateCount = form ? (form.id ? 1 : expandRepeat(form.f, rep).length) : 0;
  const totalEvents = events && !loadError ? events.length : null;
  const live = (events ?? []).filter((e) => e.display_status === "active");
  const upcoming = live.filter(e => new Date(e.ends_at).getTime() > now).sort((a,b) => a.starts_at.localeCompare(b.starts_at));
  const next = upcoming[0];
  const completed = (events ?? []).filter(e => e.display_status === "completed").sort((a,b) => b.ends_at.localeCompare(a.ends_at));
  const cancelled = (events ?? []).filter(e => e.display_status === "cancelled");
  const attended = completed.reduce((n,e) => n + (e.attended ?? 0), 0);
  const visibilityUnknown = (events ?? []).some(e => e.display_status === "visibility_unknown");
  const guestEvents = (events ?? []).filter(e => e.status === "approved" || e.status === "cancelled");
  const showGuests = (ref: string) => { setGuestRef(ref); setTab("guests"); };
  const showDoor = (ref: string) => { setDoorRef(ref); setTab("door"); };
  const showSupport = (ref: string) => { setSupportEvent(ref); setTab("help"); };
  const duplicate = (e: HE) => void editEvent(e, true);
  const visible = sortHostEvents((events ?? []).filter(e => (filter === "all" || (filter === "draft" || filter === "pending" ? e.status : e.display_status) === filter || (filter === "inactive" && e.display_status === "hidden")) && (!query.trim() || (e.title + " " + e.area).toLowerCase().includes(query.trim().toLowerCase()))), order === "recent");
  // Default history is newest completed first, before pagination; explicit sort options still work.
  const newestCompleted = order === "smart" ? visible.filter(e => e.display_status === "completed").sort((a,b) => b.ends_at.localeCompare(a.ends_at)) : [];
  let completedIndex = 0;
  const ordered = order === "smart" ? visible.map(e => e.display_status === "completed" ? newestCompleted[completedIndex++] : e) : visible;
  const displayed = ordered.slice(0,limit);
  const doorPlans = useMemo(() => all.filter((x) => x.hostId === host.id && x.day >= -1 && x.day <= 1), [all, host.id]);
  useEffect(() => { reloadCustom(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const groups: [string, HE[]][] = [
    ["Upcoming / live", displayed.filter(e => e.display_status === "active")],
    ["Needs your attention", displayed.filter((e) => e.status === "draft")],
    ["Waiting for the team", displayed.filter((e) => e.status === "pending")],
    ["Visibility not confirmed", displayed.filter(e=>e.display_status==="visibility_unknown")],
    ["Completed", displayed.filter(e => e.display_status === "completed")],
    ["Cancelled", displayed.filter(e => e.display_status === "cancelled")],
    ["Hidden", displayed.filter(e=>e.display_status==="inactive" || e.display_status==="hidden")],
  ];

  return (
    <section className="hd" data-page-pending={!events && !loadError ? "true" : undefined}>
      <motion.div className="hd-head" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <HostPhoto h={host} className="hd-av" />
        <div className="grow">
          <span className="eyebrow">Host Studio · Verified host</span>
          <h2>Hi {host.name.split(" ")[0]} 👋</h2>
          <p className="muted">{cityName(host.city_slug)} · {host.reviews ? `★ ${Number(host.avg_rating).toFixed(1)} from ${host.reviews} review${host.reviews > 1 ? "s" : ""}` : "no reviews yet"}</p>
        </div>
        <div className="hd-head-btns">
          <button type="button" className="btn btn-ink btn-sm" onClick={() => setEditOpen(true)}>✏️ Edit host profile</button>
          <Link className="btn btn-white btn-sm" href={`/host-profile/?id=${host.id}`}>Public profile</Link>
          {auth.team && <Link className="btn btn-white btn-sm" href="/admin/">Admin desk →</Link>}
        </div>
      </motion.div>
      <HostProfileEdit host={host} open={editOpen} onClose={() => setEditOpen(false)} onSaved={(h) => { if (h) setHost(h); }} />

      <nav className="hs-tabs" aria-label="Host workspace">{(["overview","events","templates","help"] as const).map(t => <button key={t} type="button" aria-pressed={tab===t || (t==="events" && (tab==="guests" || tab==="door"))} onClick={() => t === "events" ? showMyEvents() : setTab(t)}>{({overview:"Overview",events:"My events",templates:"Templates",help:"Help"})[t]}{t === "events" && totalEvents !== null && ` (${totalEvents})`}</button>)}</nav>
      {tab === "overview" && <>
        {visibilityUnknown && <p role="status">Checking event visibility… <button className="pill" onClick={load}>Refresh</button></p>}
        {loadError && <p role="alert">Couldn’t load events. <button className="pill" onClick={load}>Retry</button></p>}
        <div className="hs-stats hs-overview-stats">{[
          ["Completed events", completed.length], ["Guests attended", attended],
          ["Upcoming events", upcoming.length], ["Confirmed upcoming guests", upcoming.reduce((n,e)=>n+e.confirmed,0)],
          ["Pending team approval", (events??[]).filter(e=>e.status==="pending").length],
          ["Host rating", host.reviews ? Number(host.avg_rating).toFixed(1)+" ★" : "—"]
        ].map(([label,value]) => <div key={label}><strong>{label === "Host rating" || totalEvents !== null && (!visibilityUnknown || (label !== "Upcoming events" && label !== "Confirmed upcoming guests")) ? value : "—"}</strong><small>{label}</small></div>)}</div>
        <div className="hs-overview-summary">
          <button type="button" className="btn btn-white btn-sm" onClick={showMyEvents}>Total events · {totalEvents ?? "—"} →</button>
          {!loadError && completed[0] && <button type="button" className="hs-latest-completed" onClick={()=>{showMyEvents();setOrder("smart");setFilter("completed");}}><span>Last completed event</span><strong>{completed[0].title}</strong><small>{completed[0].attended ?? 0} {(completed[0].attended ?? 0) === 1 ? "guest" : "guests"} attended · View history →</small></button>}
        </div>
        <div className="hs-overview-grid">
          {!events ? <div className="skeleton hs-next-placeholder" aria-label="Loading next event" /> : next ? (
            <article className="hs-next">
              <span className="eyebrow">Your next event</span>
              <h3>{next.title}</h3>
              <p className="hs-next-meta">{fmtDT(next.starts_at)} · {next.area}</p>
              <div className="hs-next-capacity">
                <p><strong>{next.confirmed} of {next.seats}</strong> confirmed · {next.pending} new request{next.pending === 1 ? "" : "s"}</p>
                <progress aria-label="Seats confirmed" value={Math.min(next.confirmed, next.seats)} max={Math.max(1, next.seats)} />
              </div>
              <div className="hs-row">
                <button className="btn btn-sun btn-sm" onClick={showMyEvents}>Open My events →</button>
              </div>
            </article>
          ) : !loadError && !visibilityUnknown ? (
            <div className="hs-next-empty"><h3>No upcoming events</h3><p>Create a meetup or browse your drafts and past events.</p><button className="btn btn-white btn-sm" onClick={showMyEvents}>Open My events</button></div>
          ) : null}
        </div>
      </>}
      {(tab==="door" || tab==="guests") && <button type="button" className="btn btn-white btn-sm" onClick={() => setTab("events")}>‹ My events</button>}
      <AnimatePresence>{tab==="door" && (
        <motion.div className="hd-door" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <AdminCheckIn key={doorRef} plans={doorPlans.filter(p=>p.id===doorRef)} guestsFn="host_guest_list" />
        </motion.div>
      )}</AnimatePresence>
      {tab==="guests" && <HostGuests events={guestEvents} selected={guestRef} onSelect={setGuestRef} allowCapacityRequest />}
      {tab==="help" && <HostSupport events={guestEvents.filter(e=>e.status==="approved"&&["active","completed"].includes(e.display_status))} selected={supportEvent} />}
      <div hidden={tab!=="templates"}>
      <section className="hd-lib" aria-label="Event templates">
        <EventLibrary mode="host" city={host.city_slug} onChange={load} onHostCreated={showMyEvents} newTick={newTick}
          onCreateNew={() => openForm(null, blankEvent(host.city_slug))}
          onCustomize={(f,r)=>{openForm(null,f);setRep(r);setDirty(true);}}
          events={(events ?? []).map((e) => ({ ...e, ...(extras.get(e.id) ?? {}), host_id: host.id, host_name: host.name, waitlisted: 0, pending_req: e.req_status === "pending" ? e.req_no : null, cancel_reason: null, created_by_name: null, updated_at: e.starts_at }) as unknown as AdminEvent)} />
      </section>
      </div>
      {tab==="events" && <SharedHostEvents events={shared.events} failed={shared.failed} />}
      {tab==="events" && <section className="hs-event-filters" aria-label="My events controls">
        <div className="hs-events-head"><div><h3>My events</h3><p className="muted">Manage your events, guests and registration posters.</p></div><button className="btn btn-sun" onClick={openCreate}>＋ Create an event</button></div>
        <div className="hs-event-counts" aria-label="Event counts">{[
          ["active","Upcoming / live",live.length],["completed","Completed",completed.length],["pending","Pending",(events??[]).filter(e=>e.status==="pending").length],["draft","Drafts",(events??[]).filter(e=>e.status==="draft").length],["cancelled","Cancelled",cancelled.length],
        ].map(([value,label,count])=><button key={value} type="button" aria-pressed={filter===value} onClick={()=>{setFilter(filter===value?"all":String(value));setQuery("");}}><strong>{events&&!loadError&&(value!=="active"||!visibilityUnknown)?count:"—"}</strong><small>{label}</small></button>)}</div>
        <div className="hs-row"><input aria-label="Search my events" placeholder="Search your events" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="My event status" value={filter} onChange={e=>setFilter(e.target.value)}>{[["all","All events"],["active","Upcoming / live"],["draft","Drafts"],["pending","Pending approval"],["completed","Completed"],["cancelled","Cancelled"],["inactive","Hidden"],["visibility_unknown","Visibility unconfirmed"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><select aria-label="Sort events" value={order} onChange={e=>setOrder(e.target.value)}><option value="smart">Upcoming, then recent past</option><option value="soon">Earliest first</option><option value="recent">Latest first</option></select></div>
        {Object.keys(localDrafts).length>0&&<button type="button" className="pill hs-device-link" onClick={()=>document.getElementById("host-device-drafts")?.scrollIntoView({block:"start",behavior:"smooth"})}>Resume saved device drafts ({Object.keys(localDrafts).length})</button>}
      </section>}
      {tab==="events" && <>
      {loadError ? <div role="alert">Couldn’t load your events. <button className="pill" onClick={load}>Retry</button></div> : !events ? <div className="skeleton" style={{ minHeight: 160 }} /> : !events.length ? (
        <div className="hd-empty"><span aria-hidden="true">🎙️</span><b>No events yet.</b><p>Propose your first one. The team reviews your proposal before publishing.</p></div>
      ) : !displayed.length ? <p role="status">No matching events. Try another filter or search.</p> : groups.filter(([, l]) => l.length).map(([title, list]) => (
        <div key={title} className="hd-group">
          <h3 className="hd-group-heading">{title}<small>{list.length}</small></h3>
          {list.map((e) => {
            const pct = Math.min(100, Math.round((e.confirmed / Math.max(1, e.seats)) * 100));
            const rejected = e.status === "draft" && e.req_status === "rejected";
            const liveNow = e.display_status === "active" && Date.parse(e.starts_at) <= now && now < Date.parse(e.ends_at);
            const duration = e.title.match(/\s*\|\s*(\d+D\s*\/\s*\d+N)\s*$/i);
            const displayTitle = duration ? e.title.slice(0, duration.index).trim() : e.title;
            const badge = rejected ? "Changes needed" : liveNow ? "Live" : e.display_status === "active" ? "Upcoming"
              : e.display_status === "visibility_unknown" ? "Visibility unconfirmed" : statusLabel(e.display_status);
            return (
              <motion.article key={e.id} className="hd-ev" layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <div className="top hd-event-heading"><span className="em" aria-hidden="true">{e.emoji}</span>
                  <h4>{displayTitle}</h4>
                  <div className="hd-event-meta">
                    <time dateTime={e.starts_at}>{fmtDT(e.starts_at)}</time>
                    {duration && <span>{duration[1]}</span>}
                    <span className={`adm-chip c-${rejected ? "rejected" : e.display_status}`}>{badge}</span>
                    <span className="hd-event-place">{e.area}</span>
                  </div></div>
                {rejected && e.req_remark && <p className="hd-remark">💬 The team said: “{e.req_remark}”</p>}
                {e.status === "pending" && <p className="muted" style={{ fontSize: 13 }}>⏳ {e.req_no} · the team is checking it.</p>}
                {e.display_status === "active" && (
                  <div className="adm-occ"><div><i style={{ width: `${pct}%` }} /></div>
                    <small><b>{e.confirmed}/{e.seats}</b> confirmed · {Math.max(0, e.seats - e.confirmed)} seats left{e.attended ? ` · ${e.attended} checked in` : ""}{e.pending ? ` · ${e.pending} new requests` : ""}<WaitCount planRef={e.plan_ref} /></small></div>
                )}
                {e.display_status === "completed" && <div className="hs-completed-attendance"><strong>{e.attended ?? 0} {(e.attended ?? 0) === 1 ? "guest" : "guests"} attended</strong><small>{e.confirmed ?? 0} confirmed</small></div>}
                {e.display_status === "active" && <div className="hd-who"><span>Who&apos;s coming</span><WhoComing planRef={e.plan_ref} seats={e.seats} /></div>}
                <div className="acts">
                  {e.status === "draft" && <><button onClick={() => void editEvent(e)}>Edit</button>
                    <button className="ok" onClick={() => send(e)}>{rejected ? "Send again" : "Send to the team"}</button>
                    <button onClick={() => discard(e)}>Delete</button></>}
                  {e.status === "pending" && <button onClick={() => withdraw(e)}>Withdraw</button>}
                  {["approved", "cancelled"].includes(e.status) && <button className="hs-primary-action" onClick={() => showGuests(e.plan_ref)}>Manage guests</button>}
                  {e.status === "approved" && <EventPhotoAlbumButton planRef={e.plan_ref} />}
                  {doorPlans.some(p => p.id === e.plan_ref) && <button onClick={() => showDoor(e.plan_ref)}>📷 Door check-in</button>}
                  <details className="hs-more-actions">
                    <summary>More actions</summary>
                    <div className="acts">
                      {e.status === "approved" && <button onClick={() => showSupport(e.plan_ref)}>Request change</button>}
                      <button onClick={() => duplicate(e)}>Duplicate</button>
                      {e.display_status === "active" && <><Link href={`/event/?id=${e.plan_ref}`}>View live page</Link><CopyPlanLink planRef={e.plan_ref} /></>}
                      {shared.available && e.display_status === "active" && new Date(e.ends_at).getTime() > now && <button onClick={() => setCohostEvent(e)}>Co-host access</button>}
                      {["active", "completed"].includes(e.display_status) && <CommunityChatLink planRef={e.plan_ref} />}
                      {e.status === "approved" && new Date(e.starts_at).getTime() - now < 3600e3 && <DiaryUploader planRef={e.plan_ref} />}
                      {e.status === "approved" && new Date(e.starts_at).getTime() < now && <Link href={`/past/?diary=${e.plan_ref}`}>Photo diary</Link>}
                    </div>
                  </details>
                </div>
                <RegistrationPoster key={e.plan_ref} event={{ ...e, audience: extras.get(e.id)?.audience }} />
              </motion.article>
            );
          })}
        </div>
      ))}
      {tab==="events" && visible.length > limit && <button className="btn btn-white" onClick={()=>setLimit(n=>n+10)}>Show more events ({visible.length-limit} remaining)</button>}
      </>}
      {(tab==="overview" || tab==="events") && Object.entries(localDrafts).length > 0 && <section className="hs-preview" id="host-device-drafts"><h3>Unfinished drafts on this device</h3><p>These are saved in this browser for your signed-in account, not submitted to the team. Complete the required fields to save them online.</p>{Object.entries(localDrafts).map(([key,d]) => <div key={key} className="hs-row"><strong>{d.f.title || "Untitled event"}</strong><button className="btn btn-white btn-sm" onClick={() => { if (d.id !== null && !events?.some(e => e.id===d.id && e.status==="draft")) { toast("This online draft is no longer editable. Start a new event instead."); return; } openForm(d.id,d.f,d.step !== undefined && EVENT_STEPS[d.step] ? d.step : 0); resumedDraft.current = key; setRep(d.rep); }}>Resume</button><button className="btn btn-white btn-sm" onClick={async()=>{ if(await confirm({title:"Remove device draft?",body:"Only this saved unfinished version will be removed.",ok:"Remove",cancel:"Keep"}))clearDraft(d.id); }}>Remove</button></div>)}</section>}

      {cohostEvent && <EventCoHosts event={cohostEvent} onClose={() => setCohostEvent(null)} />}
      <Modal open={!!createMode || !!form} onClose={() => { if (createMode) { if (!copyBusy) setCreateMode(null); } else void closeForm(); }} wide drawer title={createMode ? "Create an event" : form?.id ? "Edit your event" : "Propose an event"}>
        {createMode === "choose" && <div className="hs-create-options">
          <button type="button" onClick={() => openForm(null, blankEvent(host.city_slug))}><b>Start fresh</b><span>Set up a new idea from scratch.</span></button>
          <button type="button" onClick={() => showTemplates()}><b>Use a template</b><span>Browse formats with ready-to-edit details.</span></button>
          <button type="button" onClick={() => setCreateMode("copy")}><b>Copy a past event</b><span>Reuse the format and choose a new date and venue.</span></button>
        </div>}
        {createMode === "copy" && <div className="hs-copy-events">
          <div className="hs-row"><button type="button" className="btn btn-white btn-sm" disabled={copyBusy} onClick={() => { setErr(""); setCreateMode("choose"); }}>Back</button><input type="search" aria-label="Search past events" placeholder="Search past events" value={copyQuery} onChange={e => setCopyQuery(e.target.value)} /></div>
          {loadError ? <p role="alert">Couldn’t load your past events. <button type="button" className="linkish" onClick={load}>Retry</button></p> :
            !events ? <p role="status">Loading past events…</p> :
            pastForCopy.length ? <ul>{pastForCopy.map(event => <li key={event.id}><div><b>{event.title}</b><small>{fmtDT(event.starts_at)} · {event.area}</small></div><button type="button" className="btn btn-white btn-sm" aria-label={`Copy ${event.title}`} disabled={copyBusy} onClick={() => void editEvent(event, true)}>Copy</button></li>)}</ul> :
            <p role="status">{copyQuery.trim() ? "No matching past events." : "Your completed events will appear here."}</p>}
          {copyBusy && <p role="status">Loading event details…</p>}
          {err && <p className="form-msg err" role="alert">{err}</p>}
        </div>}
        {form && <div ref={wizardRef}>
          <p className="adm-note">Online drafts are private until the team approves them. Incomplete drafts are saved in this browser.</p>
          <div className="hs-wizard" aria-label="Event creation steps">{EVENT_STEPS.map((label, i) => <button type="button" key={label} aria-current={step === i ? "step" : undefined} disabled={busy} onClick={() => goToStep(i)}>{i+1}. {label}</button>)}</div>
          {step < 3 ? <EventForm value={form.f} onChange={f => { setForm({ ...form, f }); setDirty(true); setErr(""); setFieldIssue(null); }} hosts={[]} lockCity hideHost step={step} error={fieldIssue} /> : <div className="hs-preview">
            <span className="eyebrow">Event preview</span>
            <h3>{form.f.title}</h3>
            {form.f.image_url && <img src={form.f.image_url} alt="Event cover" />}
            <div className="hs-review-line"><div><b>Event details</b><p>{cityName(form.f.city_slug)} · {form.f.event_type || form.f.category}</p></div><button type="button" className="btn btn-white btn-sm" aria-label="Edit event details" onClick={() => goToStep(0)}>Edit</button></div>
            <div className="hs-review-line"><div><b>Place and time</b><p>{form.f.area} · {form.f.starts.replace("T", " ")} to {form.f.ends.replace("T", " ")} IST</p><p>Booking closes {(form.f.closes || toLocalInput(defaultBookingClose(form.f))).replace("T", " ")} IST</p>{form.f.address && <p>Guest-only address · {form.f.address}</p>}{form.f.maps_url && <p>Guest-only map link added</p>}<p>{draftDateCount} event date{draftDateCount !== 1 ? "s" : ""}</p></div><button type="button" className="btn btn-white btn-sm" aria-label="Edit place and time" onClick={() => goToStep(1)}>Edit</button></div>
            <div className="hs-review-line"><div><b>Tickets and description</b><p>{form.f.seats} seats · {form.f.price_type === "free" || Number(form.f.price) === 0 ? "Free" : `₹${form.f.price} · ${form.f.price_type}`}</p><p>{form.f.blurb}</p></div><button type="button" className="btn btn-white btn-sm" aria-label="Edit tickets and description" onClick={() => goToStep(2)}>Edit</button></div>
          </div>}
          {!form.id && step===1 && <div className="adm-form"><RepeatPick value={rep} firstYmd={form.f.starts.slice(0, 10)} onChange={r=>{setRep(r);setDirty(true);}} /></div>}
          {err && <p className="form-msg err" role="alert">{err}</p>}
          <div className="adm-row-end">
            <button className="btn btn-white btn-sm" disabled={busy} onClick={() => step ? setStep(step-1) : void closeForm()}>{step ? "Back" : "Close"}</button>
            <button className="btn btn-white btn-sm" disabled={busy} onClick={(ev) => save(false, ev)}>Save draft</button>
            {step<3 ? <button className="btn btn-ink btn-sm" disabled={busy} onClick={() => goToStep(step + 1)}>Continue →</button> : <button className="btn btn-ink btn-sm" disabled={busy} onClick={(ev) => save(true, ev)}>Send to the team →</button>}
          </div>
        </div>}
      </Modal>
    </section>
  );
}

