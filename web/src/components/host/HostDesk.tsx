"use client";
import { CommunityChatLink } from "../chat/CommunityChatLink";
// Host desk (/host/ for approved hosts): propose events → the minglos team approves → live.
// Plus their events, seat numbers, guest list and the door scanner for their own plans.
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { burstFrom } from "../fx";
import { EventForm, type EventFormValue, type Repeat, RepeatPick, blankEvent, eventToForm, expandRepeat, formToPayload, useEventExtras, validateEvent } from "../admin/Events";
import { WhoComing } from "../EventBits";
import { DiaryUploader } from "../Diary";
import { EventLibrary } from "../EventLibrary";
import type { AdminEvent } from "../admin/Events";
import { usePlanCount } from "@/lib/eventMedia";
import { cityName } from "@/lib/events";

function WaitCount({ planRef }: { planRef: string }) {
  const c = usePlanCount(planRef, true);
  return c && c.waitlisted > 0 ? <> · <b>{c.waitlisted}</b> waiting</> : null;
}
import { Modal, fmtDT, statusLabel } from "../admin/shared";
import { AdminCheckIn } from "../pages/AdminTeam";
import { HostPhoto } from "../Home";
import { CONFIG } from "@/lib/config";
import { HostProfileEdit } from "./HostProfileEdit";

type HostRequest = {request_id:number;display_name:string;status:string;party_size:number;paid_at:string|null};
function HostPaymentRequests({event,onChange}:{event:HE;onChange:()=>void}) {
  const {client}=useAuth();
  const [rows,setRows]=useState<HostRequest[]|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState<number|null>(null);
  const [open,setOpen]=useState(false);
  const load=useCallback(async()=>{
    if (!client) return;
    const res=await client.rpc("host_payment_requests",{p_ref:event.plan_ref});
    if(res.error) {setError(res.error.message);return;}
    setRows(res.data as HostRequest[]);setError("");
  },[client,event.plan_ref]);
  useEffect(()=>{if(!open)return;void load();const timer=setInterval(load,15000);return()=>clearInterval(timer);},[open,load]);
  async function approve(id:number){
    if(!client||busy!==null)return;
    setBusy(id);setError("");
    try {
      const res=await client.rpc("host_approve_request",{p_ref:event.plan_ref,p_request:id});
      if(res.error)throw res.error;
      await load();onChange();
    }catch(err){setError((err as Error).message || "Could not approve request");}
    finally{setBusy(null);}
  }
  const paidEvent=event.price_type!=="free"&&event.price>0;
  return <details onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Guest requests &amp; payment status</summary>
    {error&&<p role="alert">{error} <button type="button" onClick={load}>Refresh</button></p>}
    {!rows&&!error&&<p>Loading requests…</p>}
    {rows?.length===0&&<p>No requests yet.</p>}
    {rows?.map(r=><div className="hd-who" key={r.request_id}>
      <span>{r.display_name} · {r.party_size} seat(s) · {r.status==="pending"?"Awaiting approval":r.paid_at?"Paid":paidEvent?"Approved · payment pending":"Confirmed · free"}</span>
      {r.status==="pending"&&<button type="button" className="btn btn-sun btn-sm" disabled={busy!==null} onClick={()=>approve(r.request_id)}>{busy===r.request_id?"Approving…":"Approve request"}</button>}
    </div>)}
  </details>;
}


export type MyHost = { id: number; name: string; city_slug: string; bio: string; photo_url: string | null; status: string; avg_rating: number | null; reviews: number;
  /** only the host themself gets these (for Edit profile) */
  phone?: string | null; email?: string | null; instagram?: string | null };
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
  const [events, setEvents] = useState<HE[] | null>(null);
  const [form, setForm] = useState<{ id: number | null; f: EventFormValue } | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [door, setDoor] = useState(false);
  const [rep, setRep] = useState<Repeat>({ days: [], weeks: 4 });
  const [libOpen, setLibOpen] = useState(false); const [newTick, setNewTick] = useState(0);
  const pickOrCreate = () => { setLibOpen(true); setNewTick((n) => n + 1); };

  const [loadError, setLoadError] = useState(false);
  const saveLock = useRef(false);
  const load = useCallback(async () => {
    if (!auth.client) return;
    try {
    const { data, error } = await auth.client.rpc("host_my_events");
    setLoadError(!!error);
    if (error) { toast("Couldn't load your events: " + error.message); return; }
    setEvents((data ?? []) as HE[]);
    } catch { setLoadError(true); }
  }, [auth.client, toast]);
  useEffect(() => { load(); }, [load]);
  const extras = useEventExtras(events ? events.map((x) => x.id) : null);
  const formOf = (e: HE) => eventToForm({ ...e, ...(extras.get(e.id) ?? {}) });
  // "＋ Add a plan" from the menus lands here with ?new=1
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("new") === "1") {
      pickOrCreate();
      u.searchParams.delete("new"); window.history.replaceState(null, "", u.toString());
    }
  }, [host.city_slug]);

  const call = async <T,>(fn: string, args: Record<string, unknown>): Promise<T | undefined> => {
    try {
    const { data, error } = await auth.client!.rpc(fn, args);
    if (error) { toast("⚠️ " + error.message); return undefined; }
    return (data ?? true) as T;
    } catch { toast("Couldn’t reach the server. Please retry."); return undefined; }
  };

  async function save(send: boolean, ev: React.MouseEvent<HTMLButtonElement>) {
    if (!form || saveLock.current) return;
    const was = form.id ? (events ?? []).find((x) => x.id === form.id) : undefined;
    const p = validateEvent(form.f, { original: was ? formOf(was) : undefined }); if (p) return setErr(p);
    saveLock.current = true;
    setErr(""); setBusy(true);
    try {
    const btn = ev.currentTarget;
    // a new event repeated on several days (alarm-style): one draft per date
    const dates = form.id ? [form.f] : expandRepeat(form.f, rep);
    if (dates.length > 1) {
      for (const g of dates) { const q = validateEvent(g); if (q) { setBusy(false); return setErr(`${g.starts.slice(0, 10)}: ${q}`); } }
      let ok = 0, created = 0;
      for (const g of dates) {
        const did = await call<number>("host_save_event_draft", { p_id: null, p_payload: formToPayload(g) });
        if (!did) break;
        created++;
        if (send && !(await call<string>("host_submit_event", { p_id: did, p_note: null }))) break;
        ok++;
      }
      setBusy(false);
      if (created && ok < dates.length) { toast(`${ok} dates completed. Check My events for saved drafts before retrying.`); setForm(null); setRep({ days: [], weeks: 4 }); await load(); return; }
      if (ok) { burstFrom(btn, ["🎉", "✨", "🙌"], 14); toast(`${ok} of ${dates.length} dates ${send ? "sent to the team" : "saved as drafts"} ✓`); setForm(null); setRep({ days: [], weeks: 4 }); load(); }
      return;
    }
    const id = await call<number>("host_save_event_draft", { p_id: form.id, p_payload: formToPayload(form.f) });
    if (id) setForm({ id, f: form.f });
    if (id && send) {
      const no = await call<string>("host_submit_event", { p_id: id, p_note: null });
      if (!no) { await load(); return; }
      if (no) { burstFrom(btn, ["🎉", "✨", "🙌"], 14); toast(`Sent to the team ✓ (${no}) You'll see their answer here`); }
    } else if (id) toast("Draft saved ✓ (not public yet)");
    setBusy(false);
    if (id) { setForm(null); load(); }
    } catch { setErr("Couldn’t save. Please retry."); } finally { saveLock.current = false; setBusy(false); }
  }
  async function send(e: HE) {
    const p = validateEvent(formOf(e)); if (p) { setErr(p); setForm({ id: e.id, f: formOf(e) }); return; }
    const no = await call<string>("host_submit_event", { p_id: e.id, p_note: null });
    if (no) { toast(`Sent to the team ✓ (${no})`); load(); }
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
  const live = (events ?? []).filter((e) => e.display_status === "active");
  const doorPlans = useMemo(() => all.filter((x) => x.hostId === host.id && x.day >= -1 && x.day <= 1), [all, host.id]);
  useEffect(() => { reloadCustom(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const groups: [string, HE[]][] = [
    ["Needs your attention", (events ?? []).filter((e) => e.status === "draft")],
    ["Waiting for the team", (events ?? []).filter((e) => e.status === "pending")],
    ["Live", live],
    ["Past & cancelled", (events ?? []).filter((e) => ["completed", "cancelled"].includes(e.display_status))],
  ];

  return (
    <section className="hd">
      <motion.div className="hd-head" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <HostPhoto h={host} className="hd-av" />
        <div className="grow">
          <span className="eyebrow">Your host desk</span>
          <h2>Hi {host.name.split(" ")[0]} 👋</h2>
          <p className="muted">{cityName(host.city_slug)} · {host.reviews ? `★ ${Number(host.avg_rating).toFixed(1)} from ${host.reviews} review${host.reviews > 1 ? "s" : ""}` : "no reviews yet"}</p>
        </div>
        <div className="hd-head-btns">
          <button type="button" className="btn btn-ink btn-sm" onClick={() => setEditOpen(true)}>✏️ Edit profile</button>
          <Link className="btn btn-white btn-sm" href={`/host-profile/?id=${host.id}`}>Public profile</Link>
        </div>
      </motion.div>
      <HostProfileEdit host={host} open={editOpen} onClose={() => setEditOpen(false)} onSaved={(h) => { if (h) setHost(h); }} />

      <div className="hd-actions">
        <motion.button whileTap={{ scale: 0.96 }} className="btn btn-sun" onClick={pickOrCreate}>＋ Propose an event</motion.button>
        {doorPlans.length > 0 && <button className="btn btn-ink" onClick={() => setDoor((d) => !d)}>{door ? "Hide door" : "📷 Door check-in"}</button>}
      </div>
      <AnimatePresence>{door && doorPlans.length > 0 && (
        <motion.div className="hd-door" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
          <AdminCheckIn plans={doorPlans} guestsFn="host_guest_list" />
        </motion.div>
      )}</AnimatePresence>

      <details className="hd-lib" open={libOpen} onToggle={(e) => setLibOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>📚 Event library: add any event with your own date</summary>
        <EventLibrary mode="host" city={host.city_slug} onChange={load} newTick={newTick}
          onCreateNew={() => { setErr(""); setForm({ id: null, f: blankEvent(host.city_slug) }); }}
          events={(events ?? []).map((e) => ({ ...e, ...(extras.get(e.id) ?? {}), host_id: host.id, host_name: host.name, waitlisted: 0, pending_req: e.req_status === "pending" ? e.req_no : null, cancel_reason: null, created_by_name: null, updated_at: e.starts_at }) as unknown as AdminEvent)} />
      </details>
      <ol className="hd-how">
        <li><b>1</b>Propose an event</li><li><b>2</b>The team checks it</li><li><b>3</b>It goes live everywhere</li>
      </ol>

      {loadError ? <div role="alert">Couldn’t load your events. <button className="pill" onClick={load}>Retry</button></div> : !events ? <div className="skeleton" style={{ minHeight: 160 }} /> : !events.length ? (
        <div className="hd-empty"><span aria-hidden="true">🎙️</span><b>No events yet.</b><p>Propose your first one. The team usually replies within a day.</p></div>
      ) : groups.filter(([, l]) => l.length).map(([title, list]) => (
        <div key={title} className="hd-group">
          <h3>{title} <small>{list.length}</small></h3>
          {list.map((e) => {
            const pct = Math.min(100, Math.round((e.confirmed / Math.max(1, e.seats)) * 100));
            const rejected = e.status === "draft" && e.req_status === "rejected";
            return (
              <motion.article key={e.id} className="hd-ev" layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <div className="top"><span className="em" aria-hidden="true">{e.emoji}</span>
                  <div className="grow"><b>{e.title}</b><small>{fmtDT(e.starts_at)} · {e.area}</small></div>
                  <span className={`adm-chip c-${rejected ? "rejected" : e.display_status}`}>{rejected ? "Changes needed" : statusLabel(e.display_status)}</span></div>
                {rejected && e.req_remark && <p className="hd-remark">💬 The team said: “{e.req_remark}”</p>}
                {e.status === "pending" && <p className="muted" style={{ fontSize: 13 }}>⏳ {e.req_no} · the team is checking it.</p>}
                {(e.display_status === "active" || e.display_status === "completed") && (
                  <div className="adm-occ"><div><i style={{ width: `${pct}%` }} /></div>
                    <small><b>{e.confirmed}/{e.seats}</b> confirmed · {Math.max(0, e.seats - e.confirmed)} seats left{e.attended ? ` · ${e.attended} came` : ""}{e.pending ? ` · ${e.pending} new requests` : ""}<WaitCount planRef={e.plan_ref} /></small></div>
                )}
                {(e.display_status === "active" || e.display_status === "completed") && <div className="hd-who"><span>Who&apos;s coming</span><WhoComing planRef={e.plan_ref} seats={e.seats} /></div>}
                {e.display_status === "active" && <HostPaymentRequests event={e} onChange={load} />}
                <div className="acts">
                  {e.status === "draft" && <><button onClick={() => { setErr(""); setForm({ id: e.id, f: formOf(e) }); }}>Edit</button>
                    <button className="ok" onClick={() => send(e)}>{rejected ? "Send again" : "Send to the team"}</button>
                    <button onClick={() => discard(e)}>Delete</button></>}
                  {e.status === "pending" && <button onClick={() => withdraw(e)}>Withdraw</button>}
                  {e.status === "approved" && <Link href={`/event/?id=${e.plan_ref}`}>View live page</Link>}
                  {e.status === "approved" && <CommunityChatLink planRef={e.plan_ref} />}
                  {e.status === "approved" && new Date(e.starts_at).getTime() - now < 3600e3 && <DiaryUploader planRef={e.plan_ref} />}
                  {e.status === "approved" && new Date(e.starts_at).getTime() < now && <Link href={`/past/?diary=${e.plan_ref}`}>Photo diary</Link>}
                  {e.display_status === "active" && new Date(e.starts_at).getTime() - now < 36 * 3600e3 && <button onClick={() => setDoor(true)}>📷 Door</button>}
                </div>
              </motion.article>
            );
          })}
        </div>
      ))}
      <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>Need to change or cancel a live event? Message the {CONFIG.brand} team on WhatsApp and they&apos;ll update it.</p>

      <Modal open={!!form} onClose={() => setForm(null)} wide title={form?.id ? "Edit your event" : "Propose an event"}>
        {form && <>
          <p className="adm-note">Saved as a draft first. Nothing is public until the team approves it.</p>
          <EventForm value={form.f} onChange={(f) => setForm({ ...form, f })} hosts={[]} lockCity hideHost />
          {!form.id && <div className="adm-form"><RepeatPick value={rep} firstYmd={form.f.starts.slice(0, 10)} onChange={setRep} /></div>}
          {err && <p className="form-msg err" role="alert">{err}</p>}
          <div className="adm-row-end">
            <button className="btn btn-white btn-sm" onClick={() => setForm(null)}>Close</button>
            <button className="btn btn-white btn-sm" disabled={busy} onClick={(ev) => save(false, ev)}>Save draft</button>
            <button className="btn btn-ink btn-sm" disabled={busy} onClick={(ev) => save(true, ev)}>Send to the team →</button>
          </div>
        </>}
      </Modal>
    </section>
  );
}
