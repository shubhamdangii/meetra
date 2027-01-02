"use client";
import { notePeriod } from "@/lib/member-time";
// Member notifications (seat approved, waitlisted, checked in…; admins also get approval requests).
// Loads once, then listens live (Supabase Realtime). A new one pops a toast on any page.
import Link from "next/link";
import { createPortal } from "react-dom";
import alertStyles from "./HostApplicationAlert.module.css";
import sheetStyles from "./NotificationsSheet.module.css";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { burst, buzz } from "./fx";
import { lockScroll } from "@/lib/scrollLock";
import { safeReturnPath } from "@/lib/profile-validation";
import { disconnectDevicePush } from "@/lib/push-device";
import { CONFIG } from "@/lib/config";

export type Note = { id: number; kind: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string };
const HOST_APPLICATION_ALERT = "team_host_application";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const b64ToBytes = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

const toastedNotes = new Set<string>();
function useNotificationsState() {
  const auth = useAuth(); const { toast } = useApp();
  const uid = auth.me?.id;
  const [snapshot, setSnapshot] = useState<{ uid?: string; list: Note[]; unread: number }>({ list: [], unread: 0 });
  const [error, setError] = useState("");
  const countGeneration = useRef(0);
  const generation = useRef(0), current = useRef(uid); current.current = uid;
  const seen = useRef(new Set<number>());
  const arriving = useRef(new Map<number, Note>());
  const loadCount = useCallback(async () => {
    if (!auth.client || !uid) return;
    const version = ++countGeneration.current;
    try { const { count, error } = await auth.client.from("admin_notifications").select("id", { count: "exact", head: true }).eq("user_id", uid).is("read_at", null);
    if (!error && version === countGeneration.current && current.current === uid) setSnapshot(s => s.uid === uid ? { ...s, unread: count ?? 0 } : s);
    } catch { /* keep the last known count until a retry succeeds */ }
  }, [auth.client, uid]);
  const load = useCallback(async () => {
    if (!auth.client || !uid) return;
    const version = ++generation.current; arriving.current.clear();
    try {
      const { data, error } = await auth.client.from("admin_notifications").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(30);
      if (version !== generation.current || current.current !== uid) return;
      if (error) throw error;
      const list = [...new Map([...((data ?? []) as Note[]), ...arriving.current.values()].map(n => [n.id,n])).values()].sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,30); arriving.current.clear(); list.forEach(n => seen.current.add(n.id));
      setSnapshot(previous => ({ uid, list, unread: previous.uid === uid ? previous.unread : 0 })); setError(""); await loadCount();
    } catch { if (version === generation.current && current.current === uid) setError("Couldn’t load notifications. Please retry."); }
  }, [auth.client, uid, loadCount]);
  useEffect(() => {
    ++generation.current; seen.current.clear(); setError(""); setSnapshot({ uid, list: [], unread: 0 }); void load();
    const refresh = () => { if (!document.hidden) void load(); };
    window.addEventListener("online", refresh); document.addEventListener("visibilitychange", refresh);
    return () => { ++generation.current; window.removeEventListener("online", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [uid, load]);
  const isTeam = !!auth.team;
  useEffect(() => {
    if (!isTeam || !uid) return;
    const refresh = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [isTeam, uid, load]);
  const toastRef = useRef(toast); toastRef.current = toast;
  const refreshMeRef = useRef(auth.refreshMe); refreshMeRef.current = auth.refreshMe;
  useEffect(() => {
    if (!auth.client || !uid) return;
    const ch = auth.client.channel(`notes-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_notifications", filter: `user_id=eq.${uid}` }, p => {
        if (current.current !== uid) return;
        if (p.eventType !== "INSERT") { void load(); return; }
        const n = p.new as Note & { user_id?: string };
        if (!Number.isSafeInteger(n.id) || (n.user_id && n.user_id !== uid)) return;
        if (seen.current.has(n.id)) return;
        seen.current.add(n.id); arriving.current.set(n.id,n);
        setSnapshot(s => ({ uid, list: [n, ...(s.uid === uid ? s.list : []).filter(x => x.id !== n.id)].slice(0,30), unread: s.uid === uid ? s.unread : 0 }));
        void loadCount().catch(() => {});
        if (n.kind === HOST_APPLICATION_ALERT) return;
        const toastKey = `${uid}:${n.id}`; if (toastedNotes.has(toastKey)) return; toastedNotes.add(toastKey); if (toastedNotes.size > 500) toastedNotes.delete(toastedNotes.values().next().value!);
        toastRef.current(n.title);
        // An actual city assignment also updates the signed-in member’s role navigation.
        if (n.kind === "subadmin_assigned") void refreshMeRef.current().catch(() => {});
        if (/approved|checked_in|subadmin_assigned/.test(n.kind)) { buzz(60); burst(innerWidth / 2, innerHeight / 3, ["🎉", "✨"], 12); }
      }).subscribe(status => { if (status === "SUBSCRIBED" && current.current === uid) void load(); });
    return () => { void auth.client?.removeChannel(ch); };
  }, [auth.client, uid, load, loadCount]);
  const markRead = async (ids: number[] | null) => {
    if (!auth.client || !uid) return false;
    try { const { error } = await auth.client.rpc("admin_notifications_mark_read", { p_ids: ids }); if (error) throw error;
      if (current.current !== uid) return false;
      ++generation.current;
      setSnapshot(s => s.uid === uid ? { ...s, list: s.list.map(n => ids === null || ids.includes(n.id) ? { ...n, read_at: n.read_at ?? new Date().toISOString() } : n) } : s);
      await loadCount(); setError(""); return true;
    } catch { if (current.current === uid) setError("Couldn’t mark notifications as read. Please retry."); return false; }
  };
  const clearAll = async () => {
    if (!auth.client || !uid) return false;
    try { const { error } = await auth.client.rpc("clear_my_notifications"); if (error) throw error;
      if (current.current === uid) { setSnapshot({ uid, list: [], unread: 0 }); setError(""); await load(); } return true;
    } catch { if (current.current === uid) setError("Couldn’t clear notifications. Please retry."); return false; }
  };
  return { uid, isTeam, list: snapshot.uid === uid ? snapshot.list : [], unread: snapshot.uid === uid ? snapshot.unread : 0, error, reload: load, markRead, clearAll };
}

const NotificationsContext = createContext<(ReturnType<typeof useNotificationsState> & {
  setHostAlertTarget: (target: HTMLDivElement | null) => void;
}) | null>(null);
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const value = useNotificationsState();
  const [hostAlertTarget, setHostAlertTarget] = useState<HTMLDivElement | null>(null);
  return <NotificationsContext.Provider value={{ ...value, setHostAlertTarget }}>
    {children}
    <HostApplicationPopup target={hostAlertTarget} />
  </NotificationsContext.Provider>;
}
export function useNotifications() {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error("useNotifications must be used inside NotificationsProvider");
  return value;
}

function HostApplicationPopup({ target }: { target: HTMLDivElement | null }) {
  const { uid, isTeam, list } = useNotifications();
  const latest = list.find(note => note.kind === HOST_APPLICATION_ALERT && !note.read_at);
  const [popup, setPopup] = useState<{ uid: string; note: Note } | null>(null);
  const shown = useRef(new Map<string, number>());

  useEffect(() => {
    if (!uid || !isTeam || !latest) return;
    const key = `minglos-host-application-popup:${uid}`;
    const show = () => {
      if (document.hidden) return;
      let previous = shown.current.get(uid) ?? 0;
      try { previous = Math.max(previous, Number(sessionStorage.getItem(key)) || 0); }
      catch { /* The in-memory receipt still prevents repeats. */ }
      if (latest.id <= previous) return;
      shown.current.set(uid, latest.id);
      try { sessionStorage.setItem(key, String(latest.id)); }
      catch { /* Some browsers may disable storage. */ }
      setPopup({ uid, note: latest });
    };
    show();
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, [uid, isTeam, latest]);

  if (!isTeam || !popup || popup.uid !== uid) return null;
  const close = () => setPopup(null);
  const href = safeReturnPath(popup.note.link, "/admin/?tab=hosts&inbox=1");
  return createPortal(
    <aside aria-label="Host application pop-up" className={`${alertStyles.popup} ${target ? alertStyles.inInbox : ""}`}>
      <div role="status">
        <strong>New host application</strong>
        <p>A host application is ready for review.</p>
      </div>
      <a href={BASE + href}>Review application</a>
      <button type="button" onClick={close} aria-label="Dismiss host application pop-up">×</button>
    </aside>,
    target ?? document.body,
  );
}

export type PushState = "unknown" | "on" | "off" | "unsupported" | "install" | "denied" | "error";
let pushBusy = false;
const pushChanged = () => window.dispatchEvent(new Event("minglos-push-change"));
const PUSH_OWNER = "minglos-push-owner";
const owner = () => { try { return localStorage.getItem(PUSH_OWNER); } catch { return null; } };
const setOwner = (uid: string | null) => { try { uid ? localStorage.setItem(PUSH_OWNER, uid) : localStorage.removeItem(PUSH_OWNER); } catch {} };
export function rememberNotificationChoice(uid: string) { try { localStorage.setItem(`minglos-notify-dismissed:${uid}`, "1"); } catch {} }
function isIosDevice() { return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
function supportState(): PushState | null {
  const ios = isIosDevice();
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "install";
  if (!window.isSecureContext || !("Notification" in window) || !("serviceWorker" in navigator)
      || !("PushManager" in window) || !CONFIG.vapidPublicKey) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return null;
}
export function usePushToggle() {
  const auth = useAuth(), uid = auth.me?.id;
  const active = useRef(uid); active.current = uid;
  const generation = useRef(0);
  const [snapshot, setSnapshot] = useState<{ uid?: string; state: PushState }>({ state: "unknown" });
  const state = snapshot.uid === uid ? snapshot.state : "unknown";
  const setState = useCallback((next: PushState) => setSnapshot({ uid, state: next }), [uid]);
  const [busy, setBusy] = useState(pushBusy);
  const [message, setMessage] = useState("");
  const refresh = useCallback(async (): Promise<PushState> => {
    const mine = ++generation.current;
    const current = () => mine === generation.current && active.current === uid && !pushBusy;
    const finish = (next: PushState) => { if (current()) setState(next); return next; };
    try {
      const unsupported = supportState();
      if (unsupported) return finish(unsupported);
      if (!uid || !auth.client) return finish("off");
      const reg = await navigator.serviceWorker.getRegistration(`${BASE}/`), sub = await reg?.pushManager?.getSubscription();
      if (!current()) return "off";
      if (sub && owner() !== uid) { try { await sub.unsubscribe(); } catch {} return finish("off"); }
      if (!sub || Notification.permission !== "granted") return finish("off");
      const { data, error } = await auth.client.rpc("my_push_sub_registered", { p_endpoint: sub.endpoint });
      if (error) return finish("error");
      return finish(data === true ? "on" : "off");
    } catch { return finish("error"); }
  }, [uid, auth.client, setState]);
  useEffect(() => {
    setMessage("");
    const sync = () => { setBusy(pushBusy); if (!pushBusy) void refresh(); };
    sync(); window.addEventListener("minglos-push-change", sync); window.addEventListener("focus", sync);
    const visible = () => { if (!document.hidden) sync(); };
    document.addEventListener("visibilitychange", visible);
    return () => { ++generation.current; window.removeEventListener("minglos-push-change", sync); window.removeEventListener("focus", sync); document.removeEventListener("visibilitychange", visible); };
  }, [refresh]);
  const enable = useCallback(async () => {
    if (pushBusy || !uid || !auth.session || !auth.client) return false;
    pushBusy = true; ++generation.current; pushChanged(); setMessage("");
    let created: PushSubscription | null = null, stage = "permission";
    try {
      const unsupported = supportState();
      if (unsupported) { setState(unsupported); return false; }
      // Request browser permission directly from a click: Safari requires a user gesture.
      const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (perm !== "granted") { if (perm === "denied") rememberNotificationChoice(uid); setState(perm === "denied" ? "denied" : "off"); setMessage(perm === "denied" ? "" : "Notification permission was not granted."); return false; }
      stage = "worker";
      let reg = await navigator.serviceWorker.getRegistration(`${BASE}/`);
      if (!reg) reg = await navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/`, updateViaCache: "none" });
      // Use the ready registration, not the installing worker returned by register().
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        reg = await Promise.race([navigator.serviceWorker.ready, new Promise<ServiceWorkerRegistration>((_, reject) => { timer = setTimeout(() => reject(new Error("Worker not ready")), 15000); })]);
      } finally { if (timer) clearTimeout(timer); }
      if (active.current !== uid) return false;
      stage = "subscribe";
      let sub = await reg.pushManager.getSubscription();
      if (sub && owner() !== uid) { if (!await sub.unsubscribe()) throw new Error("Old subscription could not close"); sub = null; }
      created = sub ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CONFIG.vapidPublicKey) });
      const j = created.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth || active.current !== uid) throw new Error("Incomplete subscription");
      stage = "server";
      const { error } = await auth.client.rpc("save_push_sub", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
      if (error || active.current !== uid) throw error || new Error("Account changed");
      setOwner(uid); rememberNotificationChoice(uid); setState("on"); setMessage(""); return true;
    } catch {
      if (created) { try { await created.unsubscribe(); } catch {} }
      if (active.current === uid) {
        setOwner(null); setState("off");
        setMessage(stage === "worker" ? "The notification service could not start."
          : stage === "server" ? "This device could not be registered."
          : stage === "subscribe" ? "A notification subscription could not be created."
          : "This browser could not request notification permission.");
      }
      return false;
    } finally { pushBusy = false; pushChanged(); }
  }, [auth.client, auth.session, uid, setState]);
  const disable = useCallback(async () => {
    if (pushBusy || !uid || !auth.client) return false;
    pushBusy = true; ++generation.current; setMessage(""); pushChanged();
    try { const ok = await disconnectDevicePush(auth.client); if (ok) rememberNotificationChoice(uid); return ok; }
    finally { pushBusy = false; pushChanged(); }
  }, [auth.client, uid]);
  return { state, busy, message, enable, disable, refresh, syncExisting: refresh };
}

const fmt = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export function NotificationPermissionRecovery({ busy, refresh }: { busy: boolean; refresh: () => Promise<PushState> }) {
  const ios = typeof navigator !== "undefined" && isIosDevice();
  return <div className="notification-recovery">
    <small role="status">Notifications are blocked on this device.</small>
    <details className="notes-help"><summary aria-label="How to allow notifications">i</summary><p>{ios ? "Open iPhone Settings → Notifications → Minglos and turn on Allow Notifications." : "Open site settings using the icon beside the browser address. Set Notifications to Allow. On Android, also check that browser notifications are allowed in phone Settings."}</p></details>
    <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={() => void refresh()}>Check permission</button>
  </div>;
}

export function DeviceNotificationSetting() {
  const push = usePushToggle();
  const [error, setError] = useState("");
  const enabled = push.state === "on";
  // iOS browser tabs cannot request web push. Give an actionable path instead
  // of a disabled Enable button; the installed app still uses the native prompt.
  if (push.state === "install") {
    return <div className="device-notifications">
      <small role="status">To enable phone alerts: Open Minglos in Safari. Tap Share, then Add to Home Screen. Open Minglos from your Home Screen and tap Enable here.</small>
    </div>;
  }
  if (push.state === "denied") return <div className="device-notifications"><NotificationPermissionRecovery busy={push.busy} refresh={push.refresh} /></div>;
  const unavailable = push.state === "unsupported";
  const detail = push.message || error || (enabled ? "On for this device"
    : unavailable ? "Unavailable in this browser"
    : push.state === "unknown" ? "Checking…" : "Off for this device");
  return <div className="device-notifications">
    <small role="status">{detail}</small>
    <button className={`btn btn-sm ${enabled ? "btn-white" : "btn-ink"}`} type="button"
      disabled={push.busy || push.state === "unknown" || unavailable}
      onClick={async () => {
        setError("");
        if (enabled) {
          if (!await push.disable()) setError("Could not turn off notifications.");
        } else {
          await push.enable();
        }
      }}>{push.busy ? "Updating…" : enabled ? "Disable" : "Enable"}</button>
  </div>;
}

// The account inbox is available on every route. Do not use the admin-only
// Modal: its CSS is loaded by the admin page, leaving an invisible scroll lock
// on other routes. Keep the sheet and its lock in the same mounted lifetime.
export function NotificationsSheet({ open, onClose, n, returnFocusRef }: { open: boolean; onClose: () => void; n: ReturnType<typeof useNotifications>; returnFocusRef?: React.RefObject<HTMLButtonElement | null> }) {
  const panel = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useLayoutEffect(() => {
    const node = panel.current;
    if (!open || !node) return;
    const previous = document.activeElement as HTMLElement | null;
    const unlock = lockScroll();
    node.querySelector<HTMLElement>("[data-notification-close]")?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (document.querySelector(".admin-security-backdrop, .confirm-bg, .notify-opt-bg")) return;
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const items = Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex="0"]')).filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); node.focus({ preventScroll: true }); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (!node.contains(document.activeElement) || document.activeElement === first)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (!node.contains(document.activeElement) || document.activeElement === last)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      unlock();
      const target = returnFocusRef?.current ?? previous;
      if (target?.isConnected && !document.querySelector(".admin-security-backdrop, .confirm-bg, .notify-opt-bg")) target.focus({ preventScroll: true });
    };
  }, [open, returnFocusRef]);
  const [onlyUnread,setOnlyUnread]=useState(false);
  const [today,setToday]=useState(()=>Date.now());
  useEffect(()=>{
    if(!open) return;
    setOnlyUnread(false); setToday(Date.now());
    const timer=window.setInterval(()=>setToday(Date.now()),60000);
    return ()=>window.clearInterval(timer);
  },[open]);
  useEffect(() => { if (open) n.reload(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  return createPortal(
    <div className={sheetStyles.backdrop} data-notification-backdrop onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={sheetStyles.sheet} ref={panel} role="dialog" aria-modal="true" aria-label="Notifications" tabIndex={-1}>
        <header className={sheetStyles.header}>
          <h2>Notifications</h2><details className="notes-help"><summary aria-label="About notifications">i</summary><p>Booking updates, reminders and account activity appear here. Enable device alerts to get updates while away.</p></details>
          <button type="button" className={sheetStyles.close} data-notification-close aria-label="Close notifications" onClick={onClose}>×</button>
        </header>
        <div className={sheetStyles.body} data-notification-scroll>
      <div className="nt">
        <DeviceNotificationSetting />
        {n.error && <p role="alert">{n.error} <button type="button" className="linkish" onClick={() => n.reload()}>Retry</button></p>}
        {n.list.length > 0 && <div style={{ display: "flex", justifyContent: "flex-end", gap: 14 }}>
          {n.unread > 0 && <button className="linkish" style={{ fontSize: 13 }} onClick={() => n.markRead(null)}>Mark all read</button>}
          <button className="linkish" style={{ fontSize: 13 }} onClick={() => { if (window.confirm("Clear all your notifications?")) n.clearAll(); }}>Clear notifications</button>
        </div>}
        {!n.list.length ? <p className="muted" style={{ textAlign: "center", padding: "20px 0" }}>No notifications yet.</p> : (
          <>
          <div className="mg-inbox" role="group" aria-label="Filter notifications">
            <button type="button" aria-pressed={!onlyUnread} onClick={()=>setOnlyUnread(false)}>All</button>
            <button type="button" aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(true)}>Unread ({n.list.filter(x=>!x.read_at).length})</button>
          </div>
          {onlyUnread && !n.list.some(x=>!x.read_at) && <p role="status">You’re all caught up.</p>}
          {["Today","Yesterday","Earlier"].map(period=>{
            const items=n.list.filter(x=>(!onlyUnread || !x.read_at) && notePeriod(x.created_at,today)===period);
            return items.length ? <section key={period} className="mg-notes"><h3>{period}</h3><ul>{items.map((x) => (
            <li key={x.id} className={x.read_at ? "" : "new"}>
              <details className="note-detail" onToggle={event=>{if(event.currentTarget.open && !onlyUnread && !x.read_at)n.markRead([x.id])}}><summary><b>{!x.read_at && <span className="sr">Unread </span>}{x.title}</b><time dateTime={x.created_at}>{fmt(x.created_at)}</time></summary><p>{x.body}</p><Link href={safeReturnPath((x.link || "/saved/").replace(/^\/meetra(?=\/)/, ""), "/saved/")} onClick={() => { if (!x.read_at) n.markRead([x.id]); onClose(); }}>
                {x.link ? "View details" : "View plans"} →</Link></details>
            </li>
          ))}</ul></section> : null;
          })}
          </>

        )}
        <button type="button" className="btn btn-white btn-sm btn-block nt-done" onClick={onClose}>Done</button>
      </div>
        </div>
      </section>
    </div>, document.body,
  );
}
