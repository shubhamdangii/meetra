"use client";
// Approval Center: every Maker-Checker request with who asked, what changes (old vs new), remarks and dates.
import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { EventForm, type AdminHost, type EventFormValue, eventToForm, formToPayload, validateEvent } from "./Events";
import { HostForm, type HostFormValue, hostPayload, hostToForm, validateHost } from "./Hosts";
import { Chip, Diff, Empty, Modal, Pager, fmtDT, useAsk, useCall, usePaged, useRpc } from "./shared";
import { useEventExtras } from "./Events";
import { rs } from "./Payments";

export type Req = {
  id: number; req_no: string; entity: "event" | "host" | "team" | "refund"; action: string; target_id: number | null; target_label: string;
  old_value: Record<string, unknown> | null; new_value: Record<string, unknown>; status: string; maker_id: string; maker_name: string | null;
  maker_note: string | null; checker_name: string | null; checker_remark: string | null; resubmits: number; created_at: string; decided_at: string | null; mine: boolean;
};
const ACTION: Record<string, string> = { create: "New", update: "Change", cancel: "Cancel", delete: "Remove", activate: "Activate", deactivate: "Deactivate", add_sub_admin: "Add sub-admin", remove_sub_admin: "Remove sub-admin", refund: "Refund" };
const ENTITY: Record<string, string> = { event: "🚀 Event", host: "🎙️ Host", team: "👥 Team", refund: "💳 Refund" };
const TABS = [["all", "All"], ["pending", "Waiting"], ["approved", "Done"], ["rejected", "Rejected"]] as const;
/** One tab per kind of change, so events, hosts, payments and team changes are never mixed up. */
const KINDS = [["", "All"], ["event", "🚀 Events"], ["host", "🎙️ Hosts"], ["refund", "💳 Payments"], ["team", "👥 Team"], ["brand", "🤝 Brands"]] as const;
type Lead = { id: number; name: string; company: string; kind: string; city_slug: string | null; status: string; created_at: string };
const LEAD_ST: Record<string, string> = { new: "New", talking: "Talking", won: "Deal done", not_now: "Not now" };

export function AdminApprovals({ focus, onChanged, goBrands }: { focus?: string; onChanged?: () => void; goBrands?: () => void }) {
  const r = useRpc<Req[]>("admin_requests_list", { p_status: null, p_limit: 300 });
  const hs = useRpc<AdminHost[]>("admin_hosts");
  const call = useCall(); const { ask, ui } = useAsk(); const app = useApp() as ReturnType<typeof useApp> & { reloadCustom?: () => void };
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("pending"); const [kind, setKind] = useState<string>("");
  const [edit, setEdit] = useState<{ req: Req; ev?: EventFormValue; host?: HostFormValue; reason?: string } | null>(null); const [err, setErr] = useState<string | null>(null);
  const actionLock = useRef(false);
  const [pending, setPending] = useState(false);
  const focused = useRef<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const hostNames = useMemo(() => new Map((hs.data ?? []).map((h) => [h.id, h.name])), [hs.data]);

  useEffect(() => {
    if (!focus || !r.data || focused.current === focus) return;
    const f = r.data.find((x) => x.req_no === focus); if (!f) return;
    focused.current = focus;
    setTab((f.status as typeof tab) in Object.fromEntries(TABS) ? (f.status as typeof tab) : "all"); setKind(f.entity);
    setQ(""); setErr(null); setOpenId(f.id);   // a notification link opens that request's details straight away
  }, [focus, r.data]);

  const ofKind = (r.data ?? []).filter((x) => !kind || x.entity === kind);
  const list = ofKind.filter((x) => (tab === "all" || x.status === tab) && (!q.trim() || [x.req_no, x.target_label, x.maker_name, x.entity, x.action, ACTION[x.action], ENTITY[x.entity], x.entity === "refund" ? "payment payments" : "", x.status].join(" ").toLowerCase().includes(q.trim().toLowerCase())));   // newest first (as the server sends them)
  const count = (t: string) => ofKind.filter((x) => t === "all" || x.status === t).length;
  // brand & venue enquiries are not admin changes, but they wait for an answer too: they get their own tab here
  const leads = useRpc<Lead[]>("admin_partner_leads", undefined, kind === "brand");
  const kindCount = (k: string) => k === "brand" ? (leads.data ?? []).filter((x) => ["new", "talking"].includes(x.status)).length : (r.data ?? []).filter((x) => !k || x.entity === k).length;
  const pg = usePaged(list, 10);
  const brandList = (leads.data ?? []).filter(x => !q.trim() || [x.name, x.company, x.kind, x.city_slug].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  const brandPg = usePaged(brandList, 10);
  useEffect(() => { pg.setPage(1); brandPg.setPage(1); }, [q, tab, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const openReq = (r.data ?? []).find((q) => q.id === openId);
  const loc = useEventExtras(openReq?.entity === "event" && openReq.target_id ? [openReq.target_id] : null).get(openReq?.target_id ?? -1);
  const done = () => { r.reload(); hs.reload(); app.reloadCustom?.(); onChanged?.(); };

  async function runAction(action: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true; setPending(true); setErr(null);
    try { await action(); }
    catch { setErr("Couldn’t confirm this action. Refresh the status before retrying."); }
    finally { actionLock.current = false; setPending(false); }
  }
  const decide = (x: Req, approve: boolean) => runAction(() => decideAction(x, approve));
  const withdraw = (x: Req) => runAction(() => withdrawAction(x));
  const resubmit = () => runAction(resubmitAction);
  async function decideAction(x: Req, approve: boolean) {
    const remark = await ask(approve ? `Approve ${x.req_no}?` : `Reject ${x.req_no}?`, approve ? "Remark" : "Reason for rejecting (the maker sees this)", { required: !approve, ok: approve ? "Approve ✓" : "Reject" });
    if (remark === null) return;
    if (await call("admin_decide_request", { p_id: x.id, p_approve: approve, p_remark: remark }, approve ? (x.entity === "refund" ? `${x.req_no} approved ✓ Sent to Razorpay` : `${x.req_no} approved ✓ Live now`) : `${x.req_no} rejected`)) { setOpenId(null); done(); }
  }
  async function withdrawAction(x: Req) { if (await call("admin_withdraw_request", { p_id: x.id }, `${x.req_no} withdrawn`)) { setOpenId(null); done(); } }
  function openResubmit(x: Req) {
    setErr(null); setOpenId(null);
    if (x.entity === "event" && ["create", "update"].includes(x.action)) setEdit({ req: x, ev: eventToForm({ ...(x.old_value ?? {}), ...x.new_value }) });
    else if (x.entity === "host" && ["create", "update"].includes(x.action)) setEdit({ req: x, host: hostToForm({ ...(x.old_value ?? {}), ...x.new_value }) });
    else setEdit({ req: x, reason: String(x.new_value.reason ?? "") });
  }
  async function resubmitAction() {
    if (!edit) return; const x = edit.req; let payload: Record<string, unknown> | null = null;
    if (edit.ev) { const p = validateEvent(edit.ev); if (p) return setErr(p); const full = formToPayload(edit.ev) as Record<string, unknown>;
      const base = formToPayload(eventToForm({ ...(x.old_value ?? {}), ...x.new_value })) as Record<string, unknown>;
      payload = x.action === "create" ? full : Object.fromEntries(Object.entries(full).filter(([k, v]) => k in x.new_value || JSON.stringify(v) !== JSON.stringify(base[k]))); }
    else if (edit.host) { const p = validateHost(edit.host); if (p) return setErr(p); const full = hostPayload(edit.host) as Record<string, unknown>;
      const base = hostPayload(hostToForm({ ...(x.old_value ?? {}), ...x.new_value })) as Record<string, unknown>;
      payload = x.action === "create" ? full : Object.fromEntries(Object.entries(full).filter(([k, v]) => k in x.new_value || JSON.stringify(v ?? null) !== JSON.stringify(base[k] ?? null))); }
    else if (x.action === "cancel") { if ((edit.reason ?? "").trim().length < 3) return setErr("Write a reason."); payload = { reason: edit.reason!.trim() }; }
    const note = await ask(`Resubmit ${x.req_no}`, "What did you fix?", { ok: "Resubmit" }); if (note === null) return;
    if (await call("admin_resubmit_request", { p_id: x.id, p_payload: payload, p_note: note }, `${x.req_no} sent again ✓`)) { setEdit(null); done(); }
  }

  return (
    <motion.section className="ops-approvals" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="ops-kpis approval-kpis">{([["pending", "Waiting", "Needs a decision"], ["approved", "Approved", "Already live"], ["rejected", "Rejected", "Needs attention"]] as const).map(([k,l,desc]) => <button key={k} type="button" className={"ops-kpi " + (k === "pending" ? "pending" : "")} aria-pressed={kind !== "brand" && tab === k} onClick={() => { if (kind === "brand") setKind(""); setTab(tab === k && kind !== "brand" ? "all" : k); }}><span>{l}</span><b>{r.data ? (kind === "brand" ? r.data.filter(x => x.status === k).length : count(k)) : "…"}</b><small>{desc}</small></button>)}</div>
      <details className="ops-info"><summary>How approvals work</summary><p>Every admin change is listed here. Main admins don&apos;t need each other: changes are live as soon as one admin makes them, and the other gets an FYI. Old requests that still wait can be approved by either admin.</p></details>
      <div className="ops-search"><input className="adm-search" aria-label="Search approvals" placeholder="Search approvals" value={q} onChange={e => setQ(e.target.value)} /><button type="button" className="btn btn-white btn-sm" onClick={() => { done(); if (kind === "brand") leads.reload(); }} aria-label="Refresh" disabled={kind === "brand" ? leads.loading : r.loading}>↻ Refresh</button></div>
      <div className="ops-tabs" role="tablist" aria-label="Type">{KINDS.map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{l} <small>{(k === "brand" ? leads.data : r.data) ? kindCount(k) : "…"}</small></button>)}</div>
      {kind !== "brand" && <div className="ops-tabs ops-status-tabs" role="tablist" aria-label="Approval status">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l} <small>{r.data ? count(k) : "…"}</small></button>)}</div>}
      <div className="ops-listhead"><b>{kind === "brand" ? "Brand enquiries" : "Approval requests"}</b><small>{(kind === "brand" ? leads.data : r.data) ? (kind === "brand" ? brandList.length : list.length) + " matching results" : "Loading results…"}</small></div>
      {kind === "brand" ? (leads.error ? <div role="alert">{leads.error} <button className="pill" onClick={leads.reload}>Retry</button></div> : !leads.data ? <div className="skeleton" style={{ minHeight: 120 }} /> : !brandList.length ? <Empty>No brand or venue enquiries match.</Empty> : (
        <><ul className="appr-list">{brandPg.items.map((x) => (
          <li key={x.id}>
            <button type="button" className="appr-main" onClick={() => goBrands?.()}><b>{x.company || x.name}</b>
              <small>🤝 {x.kind} · {x.name}{x.city_slug ? ` · ${x.city_slug}` : ""} · {fmtDT(x.created_at)}</small></button>
            <span className={`adm-chip c-${x.status === "won" ? "approved" : x.status === "talking" ? "pending" : x.status === "not_now" ? "inactive" : "draft"}`}>{LEAD_ST[x.status] ?? x.status}</span>
            <button className="adm-cta" onClick={() => goBrands?.()}>Open →</button>
          </li>))}</ul><Pager pg={brandPg} /></>)) : <>
      {r.error && <div className="form-msg err" role="alert">{r.error} <button type="button" className="pill" onClick={r.reload}>Retry</button></div>}
      {r.error ? null : !r.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !list.length ? <Empty>{q.trim() ? "No matching approvals." : tab === "pending" ? "No approvals waiting for a decision." : "No changes here."}</Empty> : (
        <ul className="appr-list">{pg.items.map((x) => (
          <li key={x.id} className={focus === x.req_no ? "focus" : ""}>
            <button type="button" className="appr-main" onClick={() => { setErr(null); setOpenId(x.id); }}>
              <span className="ops-request-id">{x.req_no} · {ENTITY[x.entity]} · {ACTION[x.action] ?? x.action}</span><b>{x.target_label}</b>
              <small>By {x.mine ? "you" : x.maker_name ?? "admin"} · {fmtDT(x.created_at)}</small>
            </button>
            <Chip s={x.status} />
            {x.status === "pending" ? <button className="adm-cta" onClick={() => { setErr(null); setOpenId(x.id); }}>Review →</button>
              : x.status === "rejected" && x.mine && x.entity !== "refund" ? <button className="adm-cta" disabled={pending} onClick={() => openResubmit(x)}>Fix →</button>
              : <button className="adm-link small" onClick={() => { setErr(null); setOpenId(x.id); }}>Details</button>}
          </li>
        ))}</ul>
      )}
      <Pager pg={pg} />
      </>}
      {(() => { const x = (r.data ?? []).find((q) => q.id === openId); return (
        <Modal open={!!x} onClose={() => { if (!actionLock.current) setOpenId(null); }} wide title={x ? `${x.req_no} · ${ACTION[x.action] ?? x.action} ${x.entity}` : ""}>
          {x && <div className="ops-approval-detail">
            <div className="ops-detail-head"><div><span className="ops-request-id">{x.req_no} · {ENTITY[x.entity]} · {ACTION[x.action] ?? x.action}</span><h2>{x.target_label}</h2></div><Chip s={x.status} /></div>
            <dl className="ops-detail-meta"><div><dt>Submitted by</dt><dd>{x.mine ? "You" : x.maker_name ?? "Admin"}</dd></div><div><dt>Submitted at</dt><dd>{fmtDT(x.created_at)}</dd></div>{x.resubmits > 0 && <div><dt>Resubmitted</dt><dd>{x.resubmits} times</dd></div>}</dl>
            {x.maker_note && <section className="ops-detail-note"><h3>Admin remarks</h3><p>{x.maker_note}</p></section>}
            <section className="ops-detail-changes"><h3>{x.entity === "refund" ? "Refund details" : "Requested changes"}</h3>
            {x.entity === "refund" ? (
              <div className="adm-diff"><table><tbody>
                <tr><td>Paid</td><td className="new">{rs(Number(x.old_value?.paid ?? 0))}</td></tr>
                <tr><td>Already refunded</td><td className="new">{rs(Number(x.old_value?.refunded ?? 0))}</td></tr>
                <tr className="chg"><td>Refund now</td><td className="new"><b>{rs(Number(x.new_value.amount ?? 0))}</b></td></tr>
                <tr><td>Left after this</td><td className="new">{rs(Number(x.new_value.balance_after ?? 0))}</td></tr>
                <tr><td>Razorpay payment</td><td className="new mono">{String(x.new_value.payment ?? "–")}</td></tr>
                <tr><td>Reason</td><td className="new">{String(x.new_value.reason ?? "–")}</td></tr>
              </tbody></table></div>
            ) : <Diff oldV={x.old_value} newV={x.new_value} hostNames={hostNames} />}
            </section>
            {x.entity === "event" && loc && (loc.maps_url || loc.address || loc.landmark || loc.meeting_point) && (
              <div className="adm-loc"><b>📍 Exact location</b>
                {loc.maps_url && <a href={loc.maps_url} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>}
                {loc.address && <span>Address: {loc.address}</span>}
                {loc.landmark && <span>Landmark: {loc.landmark}</span>}
                {loc.meeting_point && <span>Meeting point: {loc.meeting_point}</span>}
              </div>)}
            {x.decided_at && <p className="adm-decided"><b>{x.status === "approved" ? "Approved" : x.status === "rejected" ? "Rejected" : "Closed"}</b>{x.checker_name ? ` by ${x.checker_name}` : ""} · {fmtDT(x.decided_at)}
              {x.checker_remark && <><br />Remark: “{x.checker_remark}”</>}</p>}
            <div className="ops-detail-actions">
              {pending && <p role="status">Processing request…</p>}{err && <p role="alert" className="form-msg err">{err}</p>}
              {x.status === "pending" && <><button className="ok" disabled={pending} onClick={() => decide(x, true)}>✓ Approve</button><button className="no" disabled={pending} onClick={() => decide(x, false)}>✕ Reject</button></>}
              {x.status === "pending" && x.mine && <><span className="muted" style={{ fontSize: 13 }}>Still waiting (old request)</span><button disabled={pending} onClick={() => withdraw(x)}>Withdraw</button></>}
              {x.status === "rejected" && x.mine && <>{x.entity !== "refund" && <button className="ok" disabled={pending} onClick={() => openResubmit(x)}>✎ Edit & resubmit</button>}<button disabled={pending} onClick={() => withdraw(x)}>Drop it</button></>}
            </div>
</div>}
        </Modal>); })()}
      <Modal open={!!edit} onClose={() => { if (!actionLock.current) setEdit(null); }} wide title={edit ? `Edit & resubmit ${edit.req.req_no}` : ""}>
        {edit && <>
          {edit.req.checker_remark && <p className="adm-quote">Rejected because: “{edit.req.checker_remark}”</p>}
          {edit.ev && <EventForm value={edit.ev} onChange={(f) => setEdit({ ...edit, ev: f })} hosts={hs.data ?? []} lockCity={edit.req.action === "update"} />}
          {edit.host && <HostForm value={edit.host} onChange={(f) => setEdit({ ...edit, host: f })} />}
          {edit.reason !== undefined && edit.req.action === "cancel" && <div className="field"><label>Reason</label><textarea rows={3} value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></div>}
          {edit.reason !== undefined && edit.req.action !== "cancel" && <p className="muted">Nothing to edit for this request. Resubmit it with a note.</p>}
          {err && <p className="form-msg err" role="alert">{err}</p>}
          <div className="adm-row-end"><button className="btn btn-white btn-sm" onClick={() => setEdit(null)}>Close</button><button className="btn btn-ink btn-sm" disabled={pending} onClick={resubmit}>Save, live now</button></div>
        </>}
      </Modal>
      {ui}
    </motion.section>
  );
}