"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { Empty, Modal, Pager, fmtDT, usePaged } from "../admin/shared";
type Report = { id: number; reason: string; body: string; sender_name: string; plan_ref: string; created_at: string; hidden_at: string | null; resolved_at?: string | null };
export default function AdminChatReports() {
  const { client } = useAuth(); const { confirm } = useApp();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [status, setStatus] = useState<"pending" | "resolved">("pending");
  const [selected, setSelected] = useState<number | null>(null);
  const lock = useRef(false);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    if (!client) return;
    const version = ++loadVersion.current;
    setError("");
    try {
      const r = status === "pending" ? await client.rpc("community_admin_reports") : await client.rpc("community_admin_resolved_reports");
      if (version !== loadVersion.current) return;
      setError(r.error?.message ?? ""); setReports(r.error ? null : r.data as Report[]);
    } catch { if (version === loadVersion.current) { setError("Could not load reports."); setReports(null); } }
  }, [client, status]);
  useEffect(() => { void load(); }, [load]);
  const resolve = async (id: number, hide: boolean) => {
    if (!client || lock.current) return;
    lock.current = true; setBusy(true);
    try {
      if (!(await confirm({ title: hide ? "Hide this message?" : "Dismiss this report?", body: hide ? "The message will no longer be visible to the group." : "The report will be resolved without hiding the message.", ok: hide ? "Hide message" : "Dismiss report", danger: hide }))) return;
      const { error } = await client.rpc("community_resolve_report", { p_report_id: id, p_hide: hide });
      if (error) setError(error.message); else { setSelected(null); await load(); }
    } catch { setError("Could not resolve report."); }
    finally { lock.current = false; setBusy(false); }
  };
  const list = (reports ?? []).filter(r => (filter === "all" || (filter === "hidden" ? !!r.hidden_at : !r.hidden_at)) && [r.sender_name,r.plan_ref,r.reason,r.body].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
  const pg = usePaged(list,10,JSON.stringify([query,filter,status]));
  const report = reports?.find(r=>r.id===selected);
  return <section className="admin-v3-workspace">
    <div className="v3-toolbar"><p className="muted">{reports?.length ?? "…"} {status} reports · up to 100 shown</p><button className="btn btn-white btn-sm" disabled={busy} onClick={load}>Refresh</button></div>
    <div className="ops-tabs" role="group" aria-label="Report status">{(["pending","resolved"] as const).map(v=><button key={v} type="button" className={status===v?"on":""} aria-pressed={status===v} disabled={busy} onClick={()=>{if(status!==v){++loadVersion.current;setReports(null);setSelected(null);setStatus(v)}}}>{v==="pending"?"Pending":"Resolved"}</button>)}</div>
    <div className="adm-bar"><input className="adm-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search sender, event or message" aria-label="Search reports"/><select className="select" value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Message visibility"><option value="all">All messages</option><option value="visible">Visible messages</option><option value="hidden">Hidden messages</option></select></div>
    {error && <p role="alert">{error}</p>}
    {reports === null ? error ? <button className="btn btn-white" onClick={load}>Retry</button> : <div className="skeleton" style={{minHeight:100}}/> : !list.length ? <Empty>{reports.length ? "No matching reports." : status === "pending" ? "No pending reports." : "No resolved reports."}</Empty> :
      <div className="v3-list"><div className="v3-list-header"><span>Sender / message</span><span>Reason</span><span>Visibility</span><span>Details</span></div>{pg.items.map(r=><button key={r.id} className="v3-list-row" onClick={()=>{setError("");setSelected(r.id)}}><span className="v3-primary"><b>{r.sender_name}</b><small>{r.body}</small></span><span>{r.reason}</span><span className={`adm-chip ${r.hidden_at ? "c-inactive" : "c-pending"}`}>{r.hidden_at ? "Hidden" : "Visible"}</span><span className="v3-review">Review ›</span></button>)}</div>}
    <Pager pg={pg}/>
    <Modal drawer open={!!report} onClose={()=>{if(!busy)setSelected(null)}} title={status==="pending"?"Review report":"Resolved report"}>{report && <div className="v3-detail"><h3>{report.sender_name}</h3><p>{report.plan_ref} · {fmtDT(report.created_at)}</p><div className="v3-message">{report.body}</div><dl className="v3-facts"><div><dt>Reason</dt><dd>{report.reason}</dd></div><div><dt>Message visibility</dt><dd>{report.hidden_at ? "Hidden" : "Visible"}</dd></div></dl>{error && <p role="alert">{error}</p>}{status==="resolved" ? <p>Resolved {report.resolved_at ? fmtDT(report.resolved_at) : ""}</p> : <><button className="btn btn-ink" disabled={busy || !!report.hidden_at} onClick={()=>resolve(report.id,true)}>Hide message</button><button className="btn btn-white" disabled={busy} onClick={()=>resolve(report.id,false)}>Dismiss report</button></>}</div>}</Modal>
  </section>;
}
