"use client";
// Small building blocks shared by the admin desk.
import { AnimatePresence, motion } from "framer-motion";
import { lockScroll } from "@/lib/scrollLock";
import { useCallback, useEffect, useLayoutEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { CONFIG } from "@/lib/config";
import { cityLabel, getCityCatalog } from "@/lib/cities";

export const cityName = (c: string | null | undefined) => (c ? cityLabel(c) : "");
/** Read the current database-backed catalog at render time. */
export const CITIES: string[] = new Proxy([] as string[], { get: (_target, key) => {
  const active = Object.keys(CONFIG.cities).filter((slug) => CONFIG.cities[slug]?.live);
  const value = Reflect.get(active, key);
  return typeof value === "function" ? value.bind(active) : value;
} });
/** Label for an admin filter option: the city name, marked when the city is paused. */
export const cityOpt = (c: string) => cityName(c) + (getCityCatalog().some((x) => x.slug === c && !x.is_live) ? " (paused)" : "");
/** Admin FILTERS: every city in the catalog, active or not (forms that create things keep CITIES, active only). */
export const ALL_CITIES: string[] = new Proxy([] as string[], { get: (_target, key) => {
  const all = getCityCatalog().map((c) => c.slug);
  const value = Reflect.get(all, key);
  return typeof value === "function" ? value.bind(all) : value;
} });
export const CATS = ["food", "chai", "sports", "fitness", "games", "tech", "bhakti", "music", "dance", "comedy", "books", "workshop", "networking", "volunteer", "night", "outing", "art", "film", "trips"] as const;

export const fmtDT = (s: string | null | undefined) => {
  if (!s) return "–";
  const d = new Date(s);
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
};
export const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "–");
/** Date/time boxes always mean India time (IST, +05:30), whatever time zone the device is set to. */
export const toLocalInput = (s: string | null | undefined) => {
  if (!s) return "";
  const d = new Date(new Date(s).getTime() + 330 * 60e3); const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};
/** "2026-12-01T19:00" typed in a box (IST) -> milliseconds. */
export const istMs = (v: string) => (v ? new Date(`${v.slice(0, 16)}:00+05:30`).getTime() : NaN);
export const fromLocalInput = (v: string) => (v ? new Date(istMs(v)).toISOString() : "");
export const nowLocalInput = () => toLocalInput(new Date(Date.now()).toISOString());   // events may start minutes from now

export function LoadError({ label, retry }: { label: string; retry: () => void }) {
  return <div className="form-msg err" role="alert">
    Couldn’t load {label}. <button type="button" className="pill" onClick={retry}>Retry</button>
  </div>;
}

/** Calls a Supabase RPC and keeps data / loading / error together. */
export function useRpc<T>(fn: string, args?: Record<string, unknown>, enabled = true) {
  const auth = useAuth();
  const key = JSON.stringify(args ?? {});
  const scope = JSON.stringify([auth.me?.id ?? null, auth.team, fn, key, enabled]);
  const [result, setResult] = useState<{ scope: string; data: T | null; error: string | null; loading: boolean } | null>(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!auth.client || !auth.me || !enabled) { setResult(null); return; }
    setResult(prev => ({ scope, data: prev?.scope === scope ? prev.data : null, error: null, loading: true }));
    try {
      const { data, error } = await auth.client.rpc(fn, JSON.parse(key));
      if (mine !== seq.current) return;
      setResult({ scope, data: error ? null : data as T, error: error?.message ?? null, loading: false });
    } catch {
      if (mine === seq.current) setResult({ scope, data: null, error: "Couldn’t load data. Check your connection and retry.", loading: false });
    }
  }, [auth.client, auth.me?.id, fn, key, enabled, scope]);
  useEffect(() => { load(); return () => { ++seq.current; }; }, [load]);
  const current = result?.scope === scope && enabled && !!auth.me ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? null,
    loading: !!auth.client && !!auth.me && enabled && (!current || current.loading), reload: load };
}

/** Run an RPC with a toast for errors. Returns data or undefined. */
export function useCall() {
  const auth = useAuth(); const { toast } = useApp();
  return useCallback(async <T,>(fn: string, args: Record<string, unknown>, okMsg?: string): Promise<T | undefined> => {
    if (!auth.client) return;
    try {
      const { data, error } = await auth.client.rpc(fn, args);
      if (error) { if (error.message.includes("Recent authenticator verification required")) window.dispatchEvent(new Event("admin-security-verify")); else if (error.code === "42501") window.dispatchEvent(new Event("admin-security-recheck")); toast("⚠️ " + error.message); return undefined; }
      if (okMsg) toast(okMsg);
      return (data ?? true) as T;
    } catch {
      toast("Couldn’t confirm the action. Refresh its status before retrying.");
      return undefined;
    }
  }, [auth.client, toast]);
}

export function Modal({ open, onClose, title, children, wide, drawer = false }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean; drawer?: boolean }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const drawerRef=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose); closeRef.current=onClose;
  useEffect(()=>{
    if(!open || !mounted || (!drawer && !document.querySelector(".admin-v2"))) return;
    const prior=document.activeElement as HTMLElement|null;
    const modalNode = drawerRef.current; if(modalNode) modalNode.dataset.open = "true";
    const isTop = () => { const dialogs = document.querySelectorAll('.adm-modal[data-open="true"]'); return dialogs[dialogs.length - 1] === drawerRef.current; };
    const frame=requestAnimationFrame(()=>{ if(isTop() && !drawerRef.current?.contains(document.activeElement)) drawerRef.current?.querySelector<HTMLElement>(".adm-x")?.focus(); });
    const trap=(e:KeyboardEvent)=>{
      if(document.querySelector(".admin-security-backdrop"))return;
      if(e.key!=="Tab" || !isTop() || !drawerRef.current || document.querySelector(".confirm-bg")) return;
      const nodes=Array.from(drawerRef.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex="0"]')).filter(el=>el.getClientRects().length>0 && el.tabIndex>=0 && !el.matches(":disabled"));
      if(!nodes.length)return;
      const first=nodes[0],last=nodes[nodes.length-1];
      if(e.shiftKey && (document.activeElement===first || !drawerRef.current.contains(document.activeElement))){e.preventDefault();last.focus()}
      else if(!e.shiftKey && (document.activeElement===last || !drawerRef.current.contains(document.activeElement))){e.preventDefault();first.focus()}
    };
    document.addEventListener("keydown",trap);
    return ()=>{if(modalNode) modalNode.dataset.open = "false";cancelAnimationFrame(frame);document.removeEventListener("keydown",trap);if(prior?.isConnected && (!document.querySelector('.adm-modal[data-open="true"]') || prior.closest('.adm-modal[data-open="true"]')))prior.focus({preventScroll:true})};
  },[open,drawer,mounted]);
  useLayoutEffect(() => {
    if (!open || !mounted) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".admin-security-backdrop, .confirm-bg")) { const dialogs = document.querySelectorAll('.adm-modal[data-open="true"]'); if (dialogs[dialogs.length - 1] === drawerRef.current) closeRef.current(); } };
    const unlock = lockScroll();
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); unlock(); };
  }, [open, mounted]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="adm-modal-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div ref={drawerRef} data-open={open} className={`adm-modal ${wide ? "wide" : ""} ${drawer ? "adm-drawer" : ""}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
            initial={{ y: 40, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: "spring", stiffness: 320, damping: 28 }}>
            <div className="adm-modal-head"><h3>{title}</h3><button type="button" className="adm-x" aria-label="Close" onClick={onClose}>✕</button></div>
            <div className="adm-modal-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Ask for a short text (reason / remark / note) inside a modal. */
export function useAsk() {
  const [st, setSt] = useState<{ title: string; label: string; required: boolean; ok: string; resolve: (v: string | null) => void; initial: string } | null>(null);
  const [v, setV] = useState("");
  const ask = (title: string, label: string, opts: { required?: boolean; ok?: string; initial?: string } = {}) =>
    new Promise<string | null>((resolve) => { setV(opts.initial ?? ""); setSt({ title, label, required: !!opts.required, ok: opts.ok ?? "OK", resolve, initial: opts.initial ?? "" }); });
  const close = (val: string | null) => { st?.resolve(val); setSt(null); };
  const ui = (
    <Modal open={!!st} onClose={() => close(null)} title={st?.title ?? ""}>
      <form onSubmit={(e) => { e.preventDefault(); if (st?.required && v.trim().length < 3) return; close(v.trim()); }}>
        <div className="field"><label htmlFor="ask-v">{st?.label}{st?.required ? " *" : " (optional)"}</label>
          <textarea id="ask-v" rows={3} value={v} onChange={(e) => setV(e.target.value)} autoFocus maxLength={500} /></div>
        {st?.required && v.trim().length < 3 && <p className="muted" style={{ fontSize: 13 }}>At least 3 characters.</p>}
        <div className="adm-row-end"><button type="button" className="btn btn-white btn-sm" onClick={() => close(null)}>Back</button>
          <button type="submit" className="btn btn-ink btn-sm" disabled={!!st?.required && v.trim().length < 3}>{st?.ok}</button></div>
      </form>
    </Modal>
  );
  return { ask, ui };
}

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", pending: "Pending approval", approved: "Approved", active: "Active", completed: "Completed", cancelled: "Cancelled",
  rejected: "Rejected", withdrawn: "Withdrawn", inactive: "Inactive", deleted: "Deleted",
};
export const statusLabel = (s: string) => STATUS_LABEL[s] ?? s;
export function Chip({ s }: { s: string }) {
  const icon: Record<string, string> = { draft: "✎", pending: "⏳", approved: "✓", active: "●", completed: "✔", cancelled: "✕", rejected: "✕", withdrawn: "↩", inactive: "◌" };
  return <span className={`adm-chip c-${s}`}>{icon[s] ? <i aria-hidden="true">{icon[s]}</i> : null}{statusLabel(s)}</span>;
}

export function Stars({ v, n }: { v: number | null | undefined; n?: number }) {
  if (v == null) return <span className="muted" style={{ fontSize: 13 }}>No ratings yet</span>;
  const pct = Math.max(0, Math.min(100, (Number(v) / 5) * 100));
  return (
    <span className="adm-stars" title={`${v} out of 5`}><span className="v3-star-track"><span className="s-bg">★★★★★</span><span className="s-fg" style={{ width: `${pct}%` }}>★★★★★</span></span>
      <b>{Number(v).toFixed(1)}</b>{n != null && <small>({n})</small>}</span>
  );
}

const FIELD_LABEL: Record<string, string> = {
  title: "Title", category: "Category", city_slug: "City", host_id: "Host", host_name: "Host", starts_at: "Starts", ends_at: "Ends",
  booking_closes_at: "Booking closes", area: "Area", price: "Price ₹", price_type: "Price type", seats: "Seats", emoji: "Emoji",
  blurb: "Description", steps: "How it unfolds", tags: "Tags", reason: "Reason", name: "Name", bio: "Bio", photo_url: "Photo",
  phone: "Phone", email: "Email", instagram: "Instagram", status: "Status", city: "City", user_id: "Member", gallery: "Gallery",
  event_type: "Event type", image_url: "Event photo", maps_url: "Exact location", category_other: "Category (own words)",
  event_choice: "Event", assign_event: "Assigned event", new_event: "New event",
};
const show = (k: string, v: unknown) => {
  if (v == null || v === "") return "–";
  if (k === "gallery" && Array.isArray(v)) return `${v.length} photo${v.length === 1 ? "" : "s"}`;
  if (k === "event_choice") return ({ existing: "Assign an existing event", new: "Create a new event", none: "No event for now" } as Record<string, string>)[String(v)] ?? String(v);
  if (k === "new_event" && typeof v === "object") { const n = v as Record<string, string>; return `${n.title ?? "?"} · ${n.starts_at ? fmtDT(n.starts_at) : "?"} · ${n.area ?? ""}${n.price_type === "free" ? " · free" : n.price ? ` · ₹${n.price}` : ""}`; }
  if (k === "image_url" && typeof v === "string") return "photo ✓ (" + decodeURIComponent(v.split("/").slice(-2).join("/")).slice(0, 40) + ")";
  if (k === "photo_url" && typeof v === "string") return "photo ✓ (" + v.split("/").pop()!.slice(0, 18) + ")";
  if (/_at$/.test(k) && typeof v === "string") return fmtDT(v);
  if (k === "city_slug" || k === "city") return cityName(String(v));
  if (Array.isArray(v)) return v.length ? v.join(" · ") : "–";
  return String(v);
};
/** Old value vs new value table. */
export function Diff({ oldV, newV, hostNames }: { oldV: Record<string, unknown> | null; newV: Record<string, unknown> | null; hostNames?: Map<number, string> }) {
  const keys = [...new Set([...Object.keys(newV ?? {}), ...Object.keys(oldV ?? {})])].filter((k) => (k !== "host_name" || !newV?.host_id) && k !== "user_id" && k !== "application_id" && k !== "assign_plan_id");
  const linked = !!(newV?.user_id || oldV?.user_id);
  if (!keys.length) return null;
  const val = (k: string, o: Record<string, unknown> | null) => k === "host_id" && o?.[k] != null ? (hostNames?.get(Number(o[k])) ?? (o.host_name as string) ?? `#${o[k]}`) : show(k, o?.[k]);
  return (
    <div className="adm-diff"><table><thead><tr><th>Field</th>{oldV && <th>Old</th>}<th>{oldV ? "New" : "Value"}</th></tr></thead>
      <tbody>{keys.map((k) => {
        const o = val(k, oldV), n = val(k, newV); const changed = oldV && o !== n;
        return <tr key={k} className={changed ? "chg" : ""}><td>{FIELD_LABEL[k] ?? k}</td>{oldV && <td className="old">{o}</td>}<td className="new">{n}</td></tr>;
      })}{linked && <tr><td>Login</td>{oldV && <td />}<td className="new">Linked to the member&apos;s account ✓</td></tr>}</tbody></table></div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="adm-empty">{children}</div>;
}

/** 10-per-page paging that resets to page 1 when the list changes size (filters). */
export function usePaged<T>(list: T[], size = 10, resetKey = "") {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(list.length / size));
  useEffect(() => { setPage(1); }, [list.length, resetKey]);
  const p = Math.min(page, pages);
  return { page: p, pages, setPage, items: list.slice((p - 1) * size, p * size), from: list.length ? (p - 1) * size + 1 : 0, to: Math.min(p * size, list.length), total: list.length };
}
/** Server paging: reset synchronously on filter changes, never fetch an old page for new filters. */
export function useServerPage(key: string) {
  const [state, setState] = useState({ key, page: 1 });
  const page = state.key === key ? state.page : 1;
  const setPage = (page: number) => setState({ key, page });
  return { page, setPage };
}
export function serverPage<T>(items: T[], total: number, state: ReturnType<typeof useServerPage>) {
  const pages = Math.max(1, Math.ceil(total / 10));
  return { ...state, pages, items, total, from: total ? (state.page - 1) * 10 + 1 : 0,
    to: Math.min(state.page * 10, total) };
}
export function Pager({ pg }: { pg: Omit<ReturnType<typeof usePaged<unknown>>, "setPage"> & { setPage: (page: number) => void } }) {
  if (pg.total <= 10) return pg.total ? <p className="pager-sum">Showing all {pg.total}</p> : null;
  const go = (n: number) => { pg.setPage(n); setTimeout(() => window.scrollTo({ top: Math.max(0, (document.querySelector(".adm-tabs")?.getBoundingClientRect().top ?? 0) + window.scrollY - 70), behavior: "smooth" }), 0); };
  return (
    <nav className="pager" aria-label="Pages">
      <button disabled={pg.page <= 1} onClick={() => go(pg.page - 1)} aria-label="Previous page">‹ Prev</button>
      <span><b>{pg.from}–{pg.to}</b> of {pg.total}</span>
      <button disabled={pg.page >= pg.pages} onClick={() => go(pg.page + 1)} aria-label="Next page">Next ›</button>
    </nav>
  );
}
