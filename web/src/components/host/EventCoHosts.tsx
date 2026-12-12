"use client";

import { useEffect, useState } from "react";
import { fmtDT, Modal } from "../admin/shared";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { AdminCheckIn } from "../pages/AdminTeam";
import { cityName } from "@/lib/events";
import { usePublicHosts } from "@/lib/publicData";
import { HostGuests, type HostGuestEvent } from "./HostGuests";

type Role = "door" | "guests";
type Assignment = { cohost_id: number; name: string; role: Role };
type SharedEvent = HostGuestEvent & { role: Role };

const roleLabel = { door: "Door check-in", guests: "Guest requests" };

export function EventCoHosts({ event, hostId, onClose }: {
  event: { plan_ref: string; title: string }; hostId: number; onClose: () => void;
}) {
  const { client } = useAuth();
  const { confirm } = useApp();
  const hosts = usePublicHosts("all", 100);
  const [rows, setRows] = useState<Assignment[]>();
  const [person, setPerson] = useState("");
  const [role, setRole] = useState<Role>("door");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const candidates = hosts.data.filter(h => h.id !== hostId);

  useEffect(() => {
    if (!client) return;
    let current = true;
    void client.rpc("event_cohost_list", { p_ref: event.plan_ref }).then(({ data, error }) => {
      if (!current) return;
      if (error) setError(error.code === "PGRST202" ? "Co-host access is being set up." : "Couldn’t load co-host access. Close this window and try again.");
      else setRows(data as Assignment[]);
    });
    return () => { current = false; };
  }, [client, event.plan_ref, revision]);

  async function update(id: number, next: Role | null) {
    if (!client || busy) return;
    setBusy(true);
    setError("");
    try {
      const selected = candidates.find(h => h.id === id);
      if (!(await confirm(next ? {
        title: "Update event access?",
        body: `${selected?.name ?? "This co-host"} will get ${roleLabel[next].toLowerCase()} access for ${event.title} until it ends.`,
        ok: "Save access",
      } : {
        title: "Remove co-host access?", body: "Their access to this event ends immediately.", ok: "Remove",
      }))) return;
      const result = await client.rpc("set_event_cohost", { p_ref: event.plan_ref, p_cohost_id: id, p_role: next });
      if (result.error) setError("Couldn’t save co-host access. Try again.");
      else { setPerson(""); setRevision(n => n + 1); }
    } catch { setError("Couldn’t save co-host access. Try again."); }
    finally { setBusy(false); }
  }

  return <Modal open onClose={() => { if (!busy) onClose(); }} title="Co-host access">
    <div className="hs-cohosts">
      <p><strong>{event.title}</strong></p>
      <p>Choose an active Minglos host. Their access ends when this event ends.</p>
      {error && <p role="alert">{error}</p>}
      {rows?.length ? <ul className="hs-guest-list">{rows.map(row => <li key={row.cohost_id}>
        <div><b>{row.name}</b><small>{roleLabel[row.role]}</small></div>
        <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => void update(row.cohost_id, null)}>Remove</button>
      </li>)}</ul> : rows && <p>No co-hosts assigned yet.</p>}
      <label>Co-host<select value={person} onChange={e => {
        setPerson(e.target.value);
        setRole(rows?.find(row => String(row.cohost_id) === e.target.value)?.role ?? "door");
      }} disabled={busy || !hosts.loaded || !rows}>
        <option value="">Select a host</option>
        {candidates.map(h => <option key={h.id} value={h.id}>{h.name} · {cityName(h.city_slug)} · #{h.id}</option>)}
      </select></label>
      {hosts.loaded && !candidates.length && <p>No other active hosts are listed.</p>}
      <label>Access<select value={role} onChange={e => setRole(e.target.value as Role)} disabled={busy}>
        <option value="door">Door check-in</option>
        <option value="guests">Guest requests</option>
      </select></label>
      <p>{role === "door" ? "Scan passes and check in confirmed guests." : "View bookings and approve or decline new requests."}</p>
      <button type="button" className="btn btn-ink" disabled={busy || !person} onClick={() => void update(Number(person), role)}>Save access</button>
    </div>
  </Modal>;
}

export function useSharedHostEvents(enabled: boolean) {
  const { client } = useAuth();
  const [events, setEvents] = useState<SharedEvent[]>([]);
  const [available, setAvailable] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!client || !enabled) return;
    let current = true;
    const load = async () => {
      try {
        const { data, error } = await client.rpc("my_shared_host_events");
        if (!current) return;
        setAvailable(!error);
        setFailed(!!error && error.code !== "PGRST202");
        setEvents(error ? [] : (data as SharedEvent[]));
      } catch {
        if (current) { setAvailable(false); setFailed(true); setEvents([]); }
      }
    };
    void load();
    const timer = setInterval(load, 15000);
    return () => { current = false; clearInterval(timer); };
  }, [client, enabled]);
  return { events, available, failed };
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
