"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";
import styles from "./chat.module.css";
type Report = { id: number; reason: string; body: string; sender_name: string; plan_ref: string; created_at: string; hidden_at: string | null };
export default function AdminChatReports() {
  const { client } = useAuth();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!client) return;
    const r = await client.rpc("community_admin_reports");
    setError(r.error?.message ?? ""); setReports(r.error ? null : r.data as Report[]);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const resolve = async (id: number, hide: boolean) => {
    if (!client || busy) return;
    if (hide && !window.confirm("Hide this message from the group?")) return;
    setBusy(true);
    try {
      const { error } = await client.rpc("community_resolve_report", { p_report_id: id, p_hide: hide });
      if (error) setError(error.message); else await load();
    } catch { setError("Could not resolve report."); }
    finally { setBusy(false); }
  };
  return <section className={styles.shell}><h2>Community chat reports</h2><button className="btn btn-white" disabled={busy} onClick={load}>Refresh</button>
    {error && <p role="alert">{error}</p>}{reports === null ? <p>Loading reports…</p> : !reports.length ? <p>No pending reports.</p> : reports.map(r => <article key={r.id} className={styles.report}>
      <b>{r.sender_name} · {r.plan_ref}</b><p>{r.body}</p><p>Reason: {r.reason}</p><small>{new Date(r.created_at).toLocaleString()}</small>
      <button className="btn btn-ink" disabled={busy || !!r.hidden_at} onClick={() => resolve(r.id, true)}>Hide message</button><button className="btn btn-white" disabled={busy} onClick={() => resolve(r.id, false)}>Dismiss report</button>
    </article>)}</section>;
}
