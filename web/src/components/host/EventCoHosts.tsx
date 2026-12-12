"use client";

import { useEffect, useState } from "react";
import { fmtDT, Modal } from "../admin/shared";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { AdminCheckIn } from "../pages/AdminTeam";
import { HostGuests, type HostGuestEvent } from "./HostGuests";

type Role = "door" | "guests";
type Candidate = { request_id: number; name: string; role: Role | null };
type SharedEvent = HostGuestEvent & { role: Role };

const roleLabel = { door: "Door check-in", guests: "Guest requests" };

export function EventCoHosts({ event, onClose }: {
  event: { plan_ref: string; title: string }; onClose: () => void;
}) {
  const { client } = useAuth();
  const { confirm } = useApp();
  const [rows, setRows] = useState<Candidate[]>();
  const [person, setPerson] = useState("");
  const [role, setRole] = useState<Role>("door");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const assigned = rows?.filter(row => row.role !== null);

  useEffect(() => {
    if (!client) return;
    let current = true;
    void client.rpc("attendee_cohost_options", { p_ref: event.plan_ref }).then(({ data, error }) => {
      if (!current) return;
      if (error) setError(error.code === "PGRST202" ? "Co-host access is being set up." : "Couldn’t load co-host access. Close this window and try again.");
      else setRows(data as Candidate[]);
    });
    return () => { current = false; };
  }, [client, event.plan_ref, revision]);

  async function update(id: number, next: Role | null) {
    if (!client || busy) return;
    setBusy(true);
    setError("");
    try {
      const selected = rows?.find(row => row.request_id === id);
      if (!(await confirm(next ? {
        title: "Update event access?",
        body: `${selected?.name ?? "This co-host"} will get ${roleLabel[next].toLowerCase()} access for ${event.title} until it ends.`,
        ok: "Save access",
      } : {
        title: "Remove co-host access?", body: "Their access to this event ends immediately.", ok: "Remove",
      }))) return;
      const result = await client.rpc("set_attendee_cohost", { p_ref: event.plan_ref, p_request_id: id, p_role: next });
      if (result.error) {
        setError(result.error.code === "22023" ? "That guest is no longer eligible. Choose a confirmed guest." : "Couldn’t save co-host access. Try again.");
        setRevision(n => n + 1);
      }
      else { setPerson(""); setRevision(n => n + 1); }
    } catch { setError("Couldn’t save co-host access. Try again."); }
    finally { setBusy(false); }
  }

  return <Modal open onClose={() => { if (!busy) onClose(); }} title="Co-host access">
    <div className="hs-cohosts">
      <p><strong>{event.title}</strong></p>
      <p>Choose a confirmed guest from this event. Their access ends when the event ends or their booking is cancelled.</p>
      {error && <p role="alert">{error}</p>}
      {assigned?.length ? <ul className="hs-guest-list">{assigned.map(row => <li key={row.request_id}>
        <div><b>{row.name}</b><small>{row.role && roleLabel[row.role]}</small></div>
        <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => void update(row.request_id, null)}>Remove</button>
      </li>)}</ul> : rows && <p>No co-hosts assigned yet.</p>}
      <label>Guest<select aria-label="Confirmed guest" value={rows?.some(row => String(row.request_id) === person) ? person : ""} onChange={e => {
        setPerson(e.target.value);
        setRole(rows?.find(row => String(row.request_id) === e.target.value)?.role ?? "door");
      }} disabled={busy || !rows?.length}>
        <option value="">Select a confirmed guest</option>
        {rows?.map(row => <option key={row.request_id} value={row.request_id}>{row.name} · Booking #{row.request_id}</option>)}
      </select></label>
      {rows && !rows.length && <p>Confirmed guests will appear here once they have a seat.</p>}
      <label>Access<select value={role} onChange={e => setRole(e.target.value as Role)} disabled={busy}>
        <option value="door">Door check-in</option>
        <option value="guests">Guest requests</option>
      </select></label>
      <p>{role === "door" ? "Scan passes and check in confirmed guests." : "View bookings and approve or decline new requests."}</p>
      <button type="button" className="btn btn-ink" disabled={busy || !rows?.some(row => String(row.request_id) === person)} onClick={() => void update(Number(person), role)}>Save access</button>
    </div>
  </Modal>;
}

export function useSharedHostEvents(enabled: boolean) {
  const { client, session } = useAuth();
  const account = session?.user.id;
  const [result, setResult] = useState<{ account: string; events: SharedEvent[]; available: boolean; failed: boolean }>();

  useEffect(() => {
    if (!client || !enabled || !account) return;
    let current = true;
    let sequence = 0;
    const load = async () => {
      const request = ++sequence;
      try {
        const { data, error } = await client.rpc("my_shared_host_events");
        if (!current || request !== sequence) return;
        setResult({ account, events: error ? [] : (data as SharedEvent[]) ?? [],
          available: !error, failed: !!error && error.code !== "PGRST202" });
      } catch {
        if (current && request === sequence) setResult({ account, events: [], available: false, failed: true });
      }
    };
    void load();
    const timer = setInterval(load, 15000);
    const onShow = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [client, enabled, account]);
  return result && result.account === account ? { ...result, loaded: true } : { events: [], available: false, failed: false, loaded: false };
}

export function SharedHostEvents({ events, failed }: { events: SharedEvent[]; failed: boolean }) {
  const { all, reloadCustom } = useApp();
  const [ref, setRef] = useState<string>();
  const event = events.find(e => e.plan_ref === ref);
  const doorPlan = all.find(p => p.id === ref);

  if (failed) return <p role="alert">Couldn’t load shared events. The list retries automatically.</p>;
  if (!events.length) return null;
  return <section className="hs-guests" aria-label="Shared events">
    <h3>Shared with me</h3>
    <ul className="hs-guest-list">{events.map(e => <li key={e.id}>
      <div><b>{e.title}</b><small>{fmtDT(e.starts_at)}</small></div>
      <button type="button" className="btn btn-white btn-sm" onClick={() => {
        setRef(ref === e.plan_ref ? undefined : e.plan_ref);
        if (e.role === "door" && ref !== e.plan_ref) reloadCustom();
      }} aria-expanded={ref === e.plan_ref}>{roleLabel[e.role]}</button>
    </li>)}</ul>
    {event?.role === "guests" && <HostGuests events={[event]} selected={event.plan_ref} />}
    {event?.role === "door" && (doorPlan
      ? <AdminCheckIn key={event.plan_ref} plans={[doorPlan]} guestsFn="host_guest_list" delegated />
      : <p role="status">Loading event for check-in… <button className="pill" onClick={reloadCustom}>Retry</button></p>)}
  </section>;
}


export function CoHostWorkspace() {
  const auth = useAuth();
  const shared = useSharedHostEvents(!!auth.session);
  return <section className="hd">
    <h1>Co-host workspace</h1>
    {!auth.ready ? <p role="status">Loading your account…</p>
      : !auth.session ? <button type="button" className="btn btn-ink" onClick={() => auth.requireLogin("/host/shared/")}>Log in to see your shared events</button>
      : !shared.loaded ? <p role="status">Loading shared events…</p>
      : !shared.events.length && !shared.failed ? <p>No events are currently shared with you.</p>
      : <SharedHostEvents key={auth.session.user.id} events={shared.events} failed={shared.failed} />}
  </section>;
}
