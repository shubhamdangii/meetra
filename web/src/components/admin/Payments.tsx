"use client";
// Payments & refunds desk (main admins only): totals, every Razorpay transaction, refund history, and "Refund" with
// One main admin starts a refund here and it goes to Razorpay at once (owner's decision, 30 Nov); the other admin gets an FYI.
// The Razorpay key secret never comes near the website: refunds are sent by the pay-refund edge function.
import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { CountUp } from "../fx";
import { LoadError, Empty, Modal, Pager, fmtDT, useCall, usePaged, useRpc } from "./shared";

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

export function AdminPayments({ goApprovals }: { goApprovals: (req?: string) => void }) {
  const sum = useRpc<Sum>("admin_payments_summary");
  const pays = useRpc<Pay[]>("admin_payments", { p_limit: 1000 });
  const refs = useRpc<Ref[]>("admin_refunds", { p_limit: 1000 });
  const [view, setView] = useState<"tx" | "refunds">("tx");
  const [q, setQ] = useState(""); const [st, setSt] = useState("all"); const [rst, setRst] = useState("all");
  const [sel, setSel] = useState<Pay | null>(null);
  const call = useCall(); const checking = useRef(false);
  const reload = () => { sum.reload(); pays.reload(); refs.reload(); };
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
    return (pays.data ?? []).filter((p) => (st === "all" || p.status === st) && (!s || [p.rzp_payment_id, p.rzp_order_id, String(p.request_id ?? ""), p.customer_name, p.customer_email, p.customer_phone, p.plan_title]
      .some((v) => (v ?? "").toLowerCase().includes(s))));
  }, [pays.data, q, st]);
  const refList = useMemo(() => (refs.data ?? []).filter((r) => rst === "all" || r.status === rst), [refs.data, rst]);
  const txPg = usePaged(txList); const refPg = usePaged(refList);
  const n = (s: string) => (pays.data ?? []).filter((p) => p.status === s).length;
  const rn = (s: string) => (refs.data ?? []).filter((r) => r.status === s).length;

  const x = sum.data;
  const cards: [string, number, string, boolean][] = x ? [
    ["💰", x.collected, "Total collections", true], ["✅", x.successful, "Successful payments", false], ["✕", x.failed, "Failed payments", false],
    ["↩️", x.refunded, `Total refunds (${x.refunds_done})`, true], ["⏳", x.pending_refunds, `Pending refunds (${rs(x.pending_amount)})`, false], ["🧾", x.net, "Net after refunds", true],
  ] : [];

  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="dash">
      <p className="adm-note">A refund goes to Razorpay as soon as you send it, and the other admin gets an FYI. Refunds can never add up to more than what was paid.</p>
      {sum.error ? <LoadError label="payment totals" retry={sum.reload} /> : !x ? <div className="skeleton" style={{ minHeight: 120 }} /> : (
        <div className="dash-cards">{cards.map(([ic, v, l, money], i) => (
          <motion.div key={l} className="dash-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <span aria-hidden="true">{ic}</span><b>{money ? rs(v) : <CountUp to={v} />}</b><small>{l}</small></motion.div>
        ))}</div>
      )}

      <div className="adm-seg">
        <button className={view === "tx" ? "on" : ""} onClick={() => setView("tx")}>💳 Transactions <small>{pays.data?.length ?? 0}</small></button>
        <button className={view === "refunds" ? "on" : ""} onClick={() => setView("refunds")}>↩️ Refund management <small>{refs.data?.length ?? 0}</small></button>
        <button onClick={reload} aria-label="Refresh">↻</button>
      </div>

      {view === "tx" ? <>
        <div className="lib-bar" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <input className="adm-search" type="search" placeholder="Search payment ID, order ID, booking, name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search payments" />
          <select className="select" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Payment status">
            <option value="all">All statuses</option>
            {Object.entries(PAY_LABEL).map(([k, [, l]]) => <option key={k} value={k}>{l} ({n(k)})</option>)}
          </select>
        </div>
        {pays.error ? <LoadError label="transactions" retry={pays.reload} /> : !pays.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !txList.length ? <Empty>No payments yet.</Empty> : (
          <div className="tbl-wrap"><table className="adm-tbl">
            <thead><tr><th>Customer</th><th>Amount</th><th>Status</th><th>Method</th><th>Payment ID</th><th>Order ID</th><th>Booking</th><th>Date</th><th /></tr></thead>
            <tbody>{txPg.items.map((p) => (
              <tr key={p.id}>
                <td data-label="Customer"><div style={{ display: "grid", gap: 1, textAlign: "left" }}><b>{p.customer_name ?? "Member"}</b>
                  <small className="muted">{[p.customer_email, p.customer_phone].filter(Boolean).join(" · ") || "No contact"}</small>
                  <small className="muted">{p.plan_title ?? p.plan_ref}</small></div></td>
                <td data-label="Amount" className="num">{rs(p.amount)}{p.refunded_amount > 0 && <><br /><small className="muted">↩ {rs(p.refunded_amount)} refunded</small></>}</td>
                <td data-label="Status"><Pill m={PAY_LABEL} s={p.status} />{p.open_refund && <><br /><Pill m={REFUND_LABEL} s={p.open_refund} /></>}
                  {p.error_reason && <><br /><small className="muted">{p.error_reason}</small></>}</td>
                <td data-label="Method">{methodName(p.method)}</td>
                <td data-label="Payment ID" className="mono" style={{ fontSize: 12 }}>{p.rzp_payment_id ?? "–"}</td>
                <td data-label="Order ID" className="mono" style={{ fontSize: 12 }}>{p.rzp_order_id}</td>
                <td data-label="Booking">{p.request_id ? `#${p.request_id}` : "–"}</td>
                <td data-label="Date" style={{ whiteSpace: "nowrap" }}>{fmtDT(p.paid_at ?? p.created_at)}</td>
                <td data-label="">{p.refundable > 0 && !p.open_refund && ["paid", "partially_refunded", "refund_failed"].includes(p.status) && p.rzp_payment_id
                  ? <button className="adm-cta" onClick={() => setSel(p)}>Refund →</button> : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager pg={txPg} />
      </> : <>
        <div className="adm-seg">
          {[["all", "All"], ...Object.entries(REFUND_LABEL).map(([k, [, l]]) => [k, l])].map(([k, l]) =>
            <button key={k} className={rst === k ? "on" : ""} onClick={() => setRst(k)}>{l} <small>{k === "all" ? refs.data?.length ?? 0 : rn(k)}</small></button>)}
        </div>
        {refs.error ? <LoadError label="refunds" retry={refs.reload} /> : !refs.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !refList.length ? <Empty>No refunds here.</Empty> : (
          <div className="tbl-wrap"><table className="adm-tbl">
            <thead><tr><th>Refund</th><th>Amount</th><th>Status</th><th>Reason</th><th>Started by</th><th>Approved / rejected by</th><th>Razorpay refund ID</th><th>Dates</th></tr></thead>
            <tbody>{refPg.items.map((r) => (
              <tr key={r.id}>
                <td data-label="Refund"><div style={{ display: "grid", gap: 1, textAlign: "left" }}>
                  <b>{r.customer_name ?? "Member"}</b><small className="muted">{r.plan_title ?? ""}</small>
                  <small className="mono muted">{r.rzp_payment_id ?? ""}</small>
                  {r.req_no && <button className="adm-link mono" style={{ justifySelf: "start" }} onClick={() => goApprovals(r.req_no!)}>{r.req_no}</button>}</div></td>
                <td data-label="Amount" className="num">{rs(r.amount)}</td>
                <td data-label="Status"><Pill m={REFUND_LABEL} s={r.status} />{r.error && <><br /><small className="muted">{r.error}</small></>}
                  {r.status === "processing" && !r.rzp_refund_id && Date.now() - new Date(r.decided_at ?? r.created_at).getTime() > 120e3 &&
                    <><br /><button className="adm-cta" onClick={() => recheck(r)}>Check again ↻</button></>}</td>
                <td data-label="Reason">{r.reason}{r.decided_note && <><br /><small className="muted">Note: {r.decided_note}</small></>}</td>
                <td data-label="Started by">{r.source === "dashboard" ? (r.mine ? "You" : r.requested_by ?? "admin") : SOURCE[r.source]}</td>
                <td data-label="Approved / rejected by">{r.source === "dashboard" ? (r.decided_by ?? "–") : "–"}</td>
                <td data-label="Razorpay refund ID" className="mono" style={{ fontSize: 12 }}>{r.rzp_refund_id ?? "–"}</td>
                <td data-label="Dates" style={{ whiteSpace: "nowrap" }}><small>Started {fmtDT(r.created_at)}</small>
                  {r.decided_at && <><br /><small>Decided {fmtDT(r.decided_at)}</small></>}
                  {r.processed_at && <><br /><small>Processed {fmtDT(r.processed_at)}</small></>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager pg={refPg} />
      </>}

      <RefundSheet pay={sel} onClose={() => setSel(null)} onDone={(req) => { setSel(null); reload(); setView("refunds"); if (req) setRst("processing"); }} />
    </motion.section>
  );
}

function RefundSheet({ pay, onClose, onDone }: { pay: Pay | null; onClose: () => void; onDone: (req?: string) => void }) {
  const call = useCall();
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