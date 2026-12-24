"use client";
// Payments & refunds desk (main admins only): totals, every Razorpay transaction, refund history, and "Refund" with
// One main admin starts a refund here and it goes to Razorpay at once (owner's decision, 30 Nov); the other admin gets an FYI.
// The Razorpay key secret never comes near the website: refunds are sent by the pay-refund edge function.
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { ALL_CITIES, cityOpt, LoadError, Empty, Modal, Pager, fmtDT, useCall, usePaged, useRpc } from "./shared";

type Pay = {
  id: number; created_at: string; paid_at: string | null; amount: number; refunded_amount: number; refundable: number; status: string;
  method: string | null; rzp_order_id: string; rzp_payment_id: string | null; request_id: number | null; plan_ref: string; plan_title: string | null;
  user_id: string; customer_name: string | null; customer_email: string | null; customer_phone: string | null; error_reason: string | null; open_refund: string | null;
};
type Ref = {
  id: number; payment_id: number; rzp_payment_id: string | null; amount: number; reason: string; source: string; status: string;
  rzp_refund_id: string | null; rzp_status: string | null; error: string | null; req_no: string | null; requested_by: string | null;
  decided_by: string | null; decided_note: string | null; customer_name: string | null; plan_title: string | null;
  created_at: string; decided_at: string | null; processed_at: string | null; mine: boolean;
};
type Growth = { members_30d: number; repeat_members_30d: number; manual_receipts: number; manual_amount: number; unfinished_online_amount: number };
type Sum = { collected: number; successful: number; failed: number; refunded: number; refunds_done: number; pending_refunds: number; pending_amount: number; net: number };

export const rs = (paise: number | null | undefined) => `₹${((paise ?? 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: paise && paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const PAY_LABEL: Record<string, [string, string]> = {
  created: ["c-draft", "Not finished"], paid: ["c-approved", "Paid"], refund_pending: ["c-pending", "Refund in progress"],
  partially_refunded: ["c-completed", "Part refunded"], refunded: ["c-withdrawn", "Refunded"], refund_failed: ["c-rejected", "Refund failed"], failed: ["c-rejected", "Failed"],
};
export const REFUND_LABEL: Record<string, [string, string]> = {
  pending_approval: ["c-pending", "Pending Approval"], processing: ["c-draft", "Processing"], processed: ["c-approved", "Processed"],
  failed: ["c-rejected", "Failed"], rejected: ["c-cancelled", "Rejected"],
};
const SOURCE: Record<string, string> = { dashboard: "Admin", auto: "Automatic", razorpay: "Razorpay dashboard" };
const Pill = ({ m, s }: { m: Record<string, [string, string]>; s: string }) => <span className={`adm-chip ${m[s]?.[0] ?? ""}`}>{m[s]?.[1] ?? s}</span>;
const methodName = (m: string | null) => (m ? ({ upi: "UPI", card: "Card", netbanking: "Netbanking", wallet: "Wallet", emi: "EMI", paylater: "Pay later" } as Record<string, string>)[m] ?? m : "–");

export function AdminPayments({ goApprovals, initialEvent }: { goApprovals: (req?: string) => void; initialEvent?: string }) {
  const sum = useRpc<Sum>("admin_payments_summary");
  const growth = useRpc<Growth>("admin_booking_growth_summary");
  const pays = useRpc<Pay[]>("admin_payments", { p_limit: 1000 });
  const refs = useRpc<Ref[]>("admin_refunds", { p_limit: 1000 });
  const [view, setView] = useState<"tx" | "refunds">("tx");
  const { adminById } = useApp();
  const [city, setCity] = useState("");
  const cityForRef = (ref: string) => adminById(ref)?.city ?? ALL_CITIES.find(c => ref.endsWith("-"+c+"-"+ref.slice(-8)) && /\d{8}$/.test(ref)) ?? "";
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const dateMatch = (iso: string) => { const day = new Date(new Date(iso).getTime() + 330 * 60e3).toISOString().slice(0,10); return (!from || day >= from) && (!to || day <= to); };
  const [q, setQ] = useState(""); const [st, setSt] = useState("all"); const [rst, setRst] = useState("all");
  const [detailId, setDetail] = useState<number | null>(null);
  const detail=pays.data?.find(p=>p.id===detailId);
  const [refundDetailId, setRefundDetail] = useState<number | null>(null);
  const refundDetail=refs.data?.find(r=>r.id===refundDetailId);
  const [refundQ, setRefundQ] = useState("");
  const [sel, setSel] = useState<Pay | null>(null);
  const call = useCall(); const checking = useRef(false);
  const reload = () => { sum.reload(); pays.reload(); refs.reload(); growth.reload(); };
  // fresh numbers when the admin comes back (the other admin may have approved meanwhile); one reload per return
  const reloadRef = useRef(reload); reloadRef.current = reload;
  useEffect(() => {
    let last = 0;
    const again = () => { if (document.visibilityState === "visible" && Date.now() - last > 1500) { last = Date.now(); reloadRef.current(); } };
    window.addEventListener("focus", again); document.addEventListener("visibilitychange", again);
    return () => { window.removeEventListener("focus", again); document.removeEventListener("visibilitychange", again); };
  }, []);
  async function recheck(r: Ref) {
    if (checking.current) return; checking.current = true;
    if (await call("admin_recheck_refund", { p_refund: r.id }, "Checking with Razorpay again ✓")) setTimeout(reload, 4000);
    checking.current = false;
  }

  const txList = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (pays.data ?? []).filter((p) => (!initialEvent || p.plan_ref === initialEvent) && dateMatch(p.paid_at ?? p.created_at) && (!city || cityForRef(p.plan_ref) === city) && (st === "all" || p.status === st) && (!s || [p.rzp_payment_id, p.rzp_order_id, String(p.request_id ?? ""), p.customer_name, p.customer_email, p.customer_phone, p.plan_title]
      .some((v) => (v ?? "").toLowerCase().includes(s))));
  }, [pays.data, q, st, from, to, city, adminById, initialEvent]);
  const refList = useMemo(() => (refs.data ?? []).filter(r => (!initialEvent || pays.data?.some(p => p.id===r.payment_id && p.plan_ref===initialEvent)) && dateMatch(r.created_at) && (!city || pays.data?.some(p => p.id === r.payment_id && cityForRef(p.plan_ref) === city))).filter((r) => rst === "all" || (rst === "open" ? ["pending_approval", "processing"].includes(r.status) : r.status === rst)).filter(r => !refundQ.trim() || [r.customer_name,r.plan_title,r.rzp_payment_id,r.rzp_refund_id,r.req_no,r.reason].some(v => (v ?? "").toLowerCase().includes(refundQ.trim().toLowerCase()))), [refs.data, rst, refundQ, from, to, city, pays.data, adminById, initialEvent]);
  const txPg = usePaged(txList,10,JSON.stringify([q,st,from,to,city])); const refPg = usePaged(refList,10,JSON.stringify([refundQ,rst,from,to,city]));
  const eventPays=(pays.data??[]).filter(p=>!initialEvent||p.plan_ref===initialEvent);
  const eventRefunds=(refs.data??[]).filter(r=>!initialEvent||eventPays.some(p=>p.id===r.payment_id));
  const n = (s: string) => eventPays.filter((p) => p.status === s).length;
  const rn = (s: string) => eventRefunds.filter((r) => r.status === s).length;

  const x = sum.data;
  const cards: [string, number, string, boolean][] = x ? [
    ["💰", x.collected, "Total collections", true], ["✅", x.successful, "Successful payments", false], ["✕", x.failed, "Failed payments", false],
    ["↩️", x.refunded, `Total refunds (${x.refunds_done})`, true], ["⏳", x.pending_refunds, `Pending refunds (${rs(x.pending_amount)})`, false], ["🧾", x.net, "Net after refunds", true],
  ] : [];

  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="dash admin-v3-workspace">
      {initialEvent ? <p className="adm-note">Payments and refunds for this event only. Global totals are available under View all.</p> : sum.error ? <LoadError label="payment totals" retry={sum.reload} /> : !x ? <div className="skeleton" style={{ minHeight: 100 }} /> : <div className="v3-payment-summary">
        <div className="v3-metrics dash-cards">{[cards[0],cards[5],cards[4]].map(([,v,l,money])=><button type="button" className="dash-card payment-summary-card" key={l} onClick={() => { if (l.startsWith("Pending refunds")) { setView("refunds"); setRst("open"); } else { setView("tx"); setSt("all"); } }}><b>{money ? rs(v) : v}</b><small>{l}</small></button>)}</div>
        <details className="v3-more-metrics"><summary>More payment statistics</summary><div className="dash-cards v3-metrics">{[cards[1],cards[2],cards[3]].map(([,v,l,money])=><div className="dash-card" key={l}><b>{money ? rs(v) : v}</b><small>{l}</small></div>)}</div></details>
      </div>}
      {!initialEvent && <details className="v3-more-metrics"><summary>Rebooking &amp; amount tracking</summary>
        {growth.error ? <LoadError label="booking growth" retry={growth.reload} /> : !growth.data ? <div className="skeleton" style={{ minHeight: 80 }} /> : <>
          <div className="dash-cards v3-metrics">
            <div className="dash-card"><b>{growth.data.members_30d}</b><small>Approved or attended members · last 30 days</small></div>
            <div className="dash-card"><b>{growth.data.repeat_members_30d}</b><small>Members with multiple distinct approved or attended plans · last 30 days</small></div>
            <div className="dash-card"><b>{rs(growth.data.manual_amount)}</b><small>Verified manual UPI receipts ({growth.data.manual_receipts}) · all time, gross</small></div>
            <div className="dash-card"><b>{rs(growth.data.unfinished_online_amount)}</b><small>Unfinished online orders · not money collected</small></div>
          </div>
          <p>Online collections and refunds above are Razorpay only. Manual receipts are recorded gross, not bank settlement or net after refunds. Repeat members measure distinct plans, not cancellation retries.</p>
        </>}
      </details>}
      <div className="adm-seg v3-tabs">
        <button className={view === "tx" ? "on" : ""} onClick={() => setView("tx")}>💳 Transactions <small>{pays.data ? eventPays.length : "…"}</small></button>
        <button className={view === "refunds" ? "on" : ""} onClick={() => setView("refunds")}>↩️ Refund management <small>{refs.data && (!initialEvent || pays.data) ? eventRefunds.length : "…"}</small></button>
        <button onClick={reload} aria-label="Refresh">↻</button>
      </div>

      <div className="admin-date-filters"><label>From (IST)<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}/></label><label>To (IST)<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}/></label><label>City<select aria-label="City" className="select" value={city} onChange={e => setCity(e.target.value)}><option value="">All cities</option>{ALL_CITIES.map(c => <option key={c} value={c}>{cityOpt(c)}</option>)}</select></label><button type="button" className="btn btn-white btn-sm" onClick={() => {setFrom("");setTo("");setCity("");}}>Clear filters</button><small>{initialEvent ? "Filters apply only to this event." : "List filters only. Summary totals cover all dates and cities. Records without a mapped city appear under All cities."}</small></div>
      {view === "tx" ? <>
        <div className="lib-bar" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <input className="adm-search" type="search" placeholder="Search payments or customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search payments" />
          <select className="select" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Payment status">
            <option value="all">All statuses</option>
            {Object.entries(PAY_LABEL).map(([k, [, l]]) => <option key={k} value={k}>{l} ({pays.data ? n(k) : "…"})</option>)}
          </select>
        </div>
        {pays.error ? <LoadError label="transactions" retry={pays.reload} /> : !pays.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !txList.length ? <Empty>{q.trim() || st !== "all" || from || to || city ? "No matching transactions." : "No payments yet."}</Empty> : (
          <div className="v3-list"><div className="v3-list-header"><span>Customer / event</span><span>Amount</span><span>Status</span><span>Details</span></div>
            {txPg.items.map(p => <button key={p.id} className="v3-list-row" onClick={() => setDetail(p.id)}><span className="v3-primary"><b>{p.customer_name ?? "Member"}</b><small>{p.plan_title ?? p.plan_ref} · {fmtDT(p.paid_at ?? p.created_at)}</small></span><strong>{rs(p.amount)}</strong><span><Pill m={PAY_LABEL} s={p.status} />{p.open_refund && <Pill m={REFUND_LABEL} s={p.open_refund} />}</span><span className="v3-review">Review ›</span></button>)}</div>
        )}
        <Pager pg={txPg} />
      </> : <>
        <p className="adm-note">Refunds go to Razorpay immediately. The other admin gets an FYI. Total refunds cannot exceed the amount paid.</p>
        <div className="adm-seg v3-tabs">
          {[["all", "All"], ["open", "Pending refunds"], ...Object.entries(REFUND_LABEL).map(([k, [, l]]) => [k, l])].map(([k, l]) =>
            <button key={k} className={rst === k ? "on" : ""} onClick={() => setRst(k)}>{l} <small>{refs.data && (!initialEvent || pays.data) ? (k === "all" ? eventRefunds.length : k === "open" ? rn("pending_approval") + rn("processing") : rn(k)) : "…"}</small></button>)}
        </div>
        <input className="adm-search v3-search" value={refundQ} onChange={e=>setRefundQ(e.target.value)} placeholder="Search refunds" aria-label="Search refunds" />
        {initialEvent && pays.error ? <LoadError label="transactions" retry={pays.reload} /> : refs.error ? <LoadError label="refunds" retry={refs.reload} /> : !refs.data || (initialEvent && !pays.data) ? <div className="skeleton" style={{ minHeight: 160 }} /> : !refList.length ? <Empty>{refundQ.trim() || rst !== "all" || from || to || city ? "No matching refunds." : "No refunds yet."}</Empty> : (
          <div className="v3-list"><div className="v3-list-header"><span>Customer / event</span><span>Amount</span><span>Status</span><span>Details</span></div>
            {refPg.items.map(r => <button key={r.id} className="v3-list-row" onClick={() => setRefundDetail(r.id)}><span className="v3-primary"><b>{r.customer_name ?? "Member"}</b><small>{r.plan_title ?? "Refund"} · {fmtDT(r.created_at)}</small></span><strong>{rs(r.amount)}</strong><span><Pill m={REFUND_LABEL} s={r.status} /></span><span className="v3-review">Review ›</span></button>)}</div>
        )}
        <Pager pg={refPg} />
      </>}

      <Modal drawer open={!!detail} onClose={()=>setDetail(null)} title="Transaction details">
        {detail && <div className="v3-detail"><h3>{detail.customer_name ?? "Member"}</h3><p>{detail.plan_title ?? detail.plan_ref}</p><div className="v3-detail-summary"><strong>{rs(detail.amount)}</strong><Pill m={PAY_LABEL} s={detail.status}/></div><dl className="v3-facts">{[
          ["Contact", [detail.customer_email,detail.customer_phone].filter(Boolean).join(" · ")],["Method",methodName(detail.method)],["Payment ID",detail.rzp_payment_id],["Order ID",detail.rzp_order_id],["Booking",detail.request_id ? "#"+detail.request_id : null],["Date",fmtDT(detail.paid_at ?? detail.created_at)],["Refunded",rs(detail.refunded_amount)],["Refundable",rs(detail.refundable)],["Error",detail.error_reason],["Refund status",detail.open_refund ? REFUND_LABEL[detail.open_refund]?.[1] ?? detail.open_refund : null]
        ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || "–"}</dd></div>)}</dl>
        {detail.refundable > 0 && !detail.open_refund && ["paid","partially_refunded","refund_failed"].includes(detail.status) && detail.rzp_payment_id && <button className="btn btn-white" disabled={pays.loading} onClick={()=>{setSel(detail);setDetail(null)}}>Start refund</button>}</div>}
      </Modal>
      <Modal drawer open={!!refundDetail} onClose={()=>setRefundDetail(null)} title="Refund details">
        {refundDetail && <div className="v3-detail"><h3>{refundDetail.customer_name ?? "Member"}</h3><p>{refundDetail.plan_title}</p><div className="v3-detail-summary"><strong>{rs(refundDetail.amount)}</strong><Pill m={REFUND_LABEL} s={refundDetail.status}/></div><dl className="v3-facts">{[
          ["Reason",refundDetail.reason],["Note",refundDetail.decided_note],["Source",refundDetail.source === "dashboard" ? (refundDetail.mine ? "You" : refundDetail.requested_by ?? "admin") : SOURCE[refundDetail.source]],["Decided by",refundDetail.decided_by],["Payment ID",refundDetail.rzp_payment_id],["Refund ID",refundDetail.rzp_refund_id],["Started",fmtDT(refundDetail.created_at)],["Decided",refundDetail.decided_at ? fmtDT(refundDetail.decided_at) : null],["Processed",refundDetail.processed_at ? fmtDT(refundDetail.processed_at) : null],["Error",refundDetail.error]
        ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || "–"}</dd></div>)}</dl>{refundDetail.req_no && <button className="btn btn-white" onClick={()=>goApprovals(refundDetail.req_no!)}>View approval {refundDetail.req_no}</button>}{refundDetail.status === "processing" && !refundDetail.rzp_refund_id && Date.now()-new Date(refundDetail.decided_at ?? refundDetail.created_at).getTime()>120e3 && <button className="btn btn-white" disabled={refs.loading} onClick={()=>{void recheck(refundDetail);setRefundDetail(null)}}>Check again</button>}</div>}
      </Modal>
      <RefundSheet pay={sel} onClose={() => setSel(null)} onDone={(req) => { setSel(null); reload(); setView("refunds"); if (req) setRst("processing"); }} />
    </motion.section>
  );
}

function RefundSheet({ pay, onClose, onDone }: { pay: Pay | null; onClose: () => void; onDone: (req?: string) => void }) {
  const call = useCall();
  const {client}=useAuth();
  const [mode, setMode] = useState<"full" | "partial">("full");
  const [amt, setAmt] = useState(""); const [reason, setReason] = useState(""); const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const sending = useRef(false);
  useEffect(() => { if (pay) { setMode("full"); setAmt(""); setReason(""); setErr(null); } }, [pay?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pay) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const bal = pay.refundable;
  const paise = mode === "full" ? bal : Math.round(Number(amt.replace(/,/g, "")) * 100);
  const problem = !reason.trim() || reason.trim().length < 3 ? "Write a reason (at least 3 characters)."
    : !Number.isFinite(paise) || paise <= 0 ? "Enter an amount above 0."
    : paise > bal ? `Only ${rs(bal)} can still be refunded.`
    : mode === "partial" && !/^\d+(\.\d{1,2})?$/.test(amt.trim()) ? "Use a number like 50 or 49.50." : null;

  async function send() {
    if (sending.current) return;                    // double click: only one request
    if (problem) return setErr(problem);
    sending.current = true; setBusy(true); setErr(null);
    try {
      if(!client) {setErr("Sign in again.");return}
      const gate=await client.rpc("admin_security_status");
      const access=Array.isArray(gate.data)?gate.data[0]:gate.data;
      if(gate.error || !access?.unlocked || !access?.recent){setErr("Verify your authenticator again before sending a refund. Nothing was sent.");window.dispatchEvent(new Event("admin-security-verify"));return}

      const req = await call<string>("admin_start_refund", { p_payment: pay!.id, p_amount: paise, p_reason: reason.trim() }, `Refund ${rs(paise)} submitted ✓`);
      if (req) onDone(typeof req === "string" ? req : undefined);
      else setErr("Refund status is unconfirmed. Refresh Payments before retrying to avoid a duplicate refund.");
    } catch { setErr("Refund status is unconfirmed. Refresh Payments before retrying."); }
    finally { sending.current = false; setBusy(false); }
  }

  return (
    <Modal open onClose={() => { if (!sending.current) onClose(); }} title={`Refund ${pay.customer_name ?? "member"}`}>
      <div style={{ display: "grid", gap: 12 }}>
        <dl className="rq-facts" style={{ margin: 0 }}>
          <div><dt>Original amount</dt><dd><b>{rs(pay.amount)}</b></dd></div>
          <div><dt>Already refunded</dt><dd>{rs(pay.amount - bal)}</dd></div>
          <div><dt>Can still refund</dt><dd><b>{rs(bal)}</b></dd></div>
          <div><dt>Payment ID</dt><dd className="mono" style={{ fontSize: 12 }}>{pay.rzp_payment_id}</dd></div>
        </dl>
        <div className="adm-seg" style={{ marginBottom: 0 }}>
          <button type="button" disabled={busy} className={mode === "full" ? "on" : ""} onClick={() => setMode("full")}>Full refund {rs(bal)}</button>
          <button type="button" disabled={busy} className={mode === "partial" ? "on" : ""} onClick={() => setMode("partial")}>Partial refund</button>
        </div>
        {mode === "partial" && <div className="field"><label htmlFor="rf-amt">Amount in ₹ (up to {rs(bal)})</label>
          <input id="rf-amt" disabled={busy} inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="e.g. 50" autoFocus /></div>}
        <div className="field"><label htmlFor="rf-why">Reason *</label>
          <textarea id="rf-why" disabled={busy} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this money going back?" /></div>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>This goes to Razorpay right away and can&apos;t be undone. Razorpay sends {Number.isFinite(paise) && paise > 0 && paise <= bal ? rs(paise) : "the money"} back to the customer.</p>
        {err && <p className="form-msg err" role="alert">{err}</p>}
        <div className="adm-row-end"><button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={onClose}>Back</button>
          <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send refund now"}</button></div>
      </div>
    </Modal>
  );
}
