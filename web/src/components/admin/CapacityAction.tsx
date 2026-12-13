"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "../AuthProvider";

type CapacityRequest = {
  id: number; plan_ref: string; event_title: string; host_name: string;
  previous_capacity: number; requested_capacity: number; current_capacity: number;
  reason: string; status: "pending" | "approved" | "rejected"; decision_note: string | null;
};

export function CapacityAction({ planRef, capacity, host = false, onChanged }: {
  planRef: string; capacity: number; host?: boolean; onChanged: () => void;
}) {
  const { client } = useAuth();
  const [open, setOpen] = useState(false);
  const [additional, setAdditional] = useState("10");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const max = 500 - capacity;
  const extra = Number(additional);
  const valid = Number.isInteger(extra) && extra > 0 && extra <= max && reason.trim().length >= 3;
  async function submit() {
    if (!client || !valid || lock.current) return;
    lock.current = true; setBusy(true); setNotice("");
    try {
      const args = { p_ref: planRef, p_expected: capacity, p_capacity: capacity + extra };
      const { error } = host
        ? await client.rpc("request_event_capacity", { ...args, p_reason: reason.trim() })
        : await client.rpc("admin_increase_event_capacity", { ...args, p_note: reason.trim() });
      if (error) {
        setNotice(error.code === "23505" ? "A capacity request is already pending." : error.message);
        return;
      }
      setOpen(false); setReason("");
      setNotice(host ? "Request sent to the main admin for approval." : "Capacity increased. Waiting list updated.");
      onChanged();
    } catch { setNotice("Could not confirm the change. Refresh before retrying."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="hs-help">
    {!open && <button type="button" className="btn btn-white btn-sm" disabled={max <= 0} onClick={() => { setAdditional(String(Math.min(10, max))); setReason(""); setOpen(true); setNotice(""); }}>{host ? "Request capacity increase" : "Increase capacity"}</button>}
    {open && <div className="hs-preview">
      <strong>{host ? "Request additional seats" : "Increase event capacity"}</strong>
      <p>Current capacity: {capacity} seats</p>
      <label>Additional seats<input aria-label="Additional seats" type="number" min={1} max={max} step={1} value={additional} disabled={busy} onChange={e => setAdditional(e.target.value)} /></label>
      <div className="hs-row">{[5, 10, 20, 50].filter(n => n <= max).map(n => <button key={n} type="button" className="btn btn-white btn-sm" aria-pressed={extra === n} disabled={busy} onClick={() => setAdditional(String(n))}>+{n}</button>)}</div>
      {Number.isInteger(extra) && extra > 0 && extra <= max && <p>New capacity: <b>{capacity + extra} seats</b></p>}
      <label>{host ? "Reason for requesting more seats" : "Reason for the increase"}<textarea aria-label="Capacity reason" maxLength={500} rows={3} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} /></label>
      <p>Confirm the venue can accommodate the additional guests. Price, location and timing stay unchanged.</p>
      <div className="hs-row"><button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</button><button type="button" className="btn btn-ink btn-sm" disabled={busy || !client || !valid} onClick={submit}>{busy ? "Submitting…" : host ? "Send request" : "Confirm increase"}</button></div>
    </div>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

export function CapacityRequests({ host = false }: { host?: boolean }) {
  const { client } = useAuth();
  const [rows, setRows] = useState<CapacityRequest[] | null>(null);
  const [selected, setSelected] = useState<CapacityRequest | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function load() {
    if (!client) return;
    try {
      const { data, error: rpcError } = await client.rpc("list_event_capacity_requests");
      if (rpcError) throw rpcError;
      setRows(data ?? []); setError("");
    } catch { setError("Could not load capacity requests. Refresh to retry."); }
  }
  useEffect(() => { void load(); }, [client]); // eslint-disable-line react-hooks/exhaustive-deps
  async function review(approve: boolean) {
    if (!client || !selected || note.trim().length < 3 || lock.current) return;
    if (approve && selected.current_capacity !== selected.previous_capacity) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const { error: rpcError } = approve
        ? await client.rpc("admin_increase_event_capacity", { p_ref: selected.plan_ref, p_expected: selected.previous_capacity, p_capacity: selected.requested_capacity, p_note: note.trim(), p_request_id: selected.id })
        : await client.rpc("admin_reject_event_capacity", { p_id: selected.id, p_note: note.trim() });
      if (rpcError) { setError(rpcError.message); return; }
      setSelected(null); setNote(""); await load();
    } catch { setError("Could not confirm the decision. Refresh before retrying."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="hs-help">
    <div className="hs-row"><h3>{host ? "My capacity requests" : "Seat capacity requests"}</h3><button className="btn btn-white btn-sm" disabled={busy} onClick={load}>Refresh</button></div>
    {error && <p role="alert">{error}</p>}
    {rows === null ? <p>Loading capacity requests…</p> : !rows.length ? <p>No capacity requests yet.</p> : rows.map(r => <article className="hs-preview" key={r.id}>
      <strong>{r.event_title} · {r.previous_capacity} → {r.requested_capacity} seats</strong>
      <p>{!host && r.host_name + " · "}{r.status === "pending" ? "Pending approval" : r.status === "approved" ? "Approved" : "Rejected"}</p>
      <p>{r.reason}</p>{r.decision_note && <p>Admin response: {r.decision_note}</p>}
      {!host && r.status === "pending" && <button className="btn btn-white btn-sm" disabled={busy} onClick={() => { setSelected(r); setNote(""); }}>Review capacity request</button>}
    </article>)}
    {!host && selected && <div className="hs-preview">
      <h4>{selected.event_title}: {selected.previous_capacity} → {selected.requested_capacity} seats</h4>
      {selected.current_capacity !== selected.previous_capacity && <p role="alert">Capacity has changed. Reject this request and ask the host to submit a new one.</p>}
      <p>Confirm venue capacity before approving. Approval updates seats only.</p>
      <label>Decision reason<textarea aria-label="Capacity decision reason" rows={3} maxLength={500} disabled={busy} value={note} onChange={e => setNote(e.target.value)} /></label>
      <div className="hs-row"><button className="btn btn-white btn-sm" disabled={busy} onClick={() => setSelected(null)}>Cancel</button><button className="btn btn-white btn-sm" disabled={busy || note.trim().length < 3} onClick={() => review(false)}>Reject request</button><button className="btn btn-ink btn-sm" disabled={busy || note.trim().length < 3 || selected.current_capacity !== selected.previous_capacity} onClick={() => review(true)}>Approve increase</button></div>
    </div>}
  </section>;
}
