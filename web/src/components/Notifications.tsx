"use client";
import { notePeriod } from "@/lib/member-time";
// Member notifications (seat approved, waitlisted, checked in…; admins also get approval requests).
// Loads once, then listens live (Supabase Realtime). A new one pops a toast on any page.
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { burst, buzz } from "./fx";
import { Modal } from "./admin/shared";
import { safeReturnPath } from "@/lib/profile-validation";
import { disconnectDevicePush } from "@/lib/push-device";
import { CONFIG } from "@/lib/config";

export type Note = { id: number; kind: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string };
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
  const toastRef = useRef(toast); toastRef.current = toast;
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
        const toastKey = `${uid}:${n.id}`; if (toastedNotes.has(toastKey)) return; toastedNotes.add(toastKey); if (toastedNotes.size > 500) toastedNotes.delete(toastedNotes.values().next().value!);
        toastRef.current(n.title);
        if (/approved|checked_in/.test(n.kind)) { buzz(60); burst(innerWidth / 2, innerHeight / 3, ["🎉", "✨"], 12); }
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
  return { list: snapshot.uid === uid ? snapshot.list : [], unread: snapshot.uid === uid ? snapshot.unread : 0, error, reload: load, markRead, clearAll };
}

const NotificationsContext = createContext<ReturnType<typeof useNotificationsState> | null>(null);
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const value = useNotificationsState();
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
export function useNotifications() {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error("useNotifications must be used inside NotificationsProvider");
  return value;
}

export type PushState = "unknown" | "on" | "off" | "unsupported" | "install" | "denied" | "error";
let pushBusy = false;
const pushChanged = () => window.dispatchEvent(new Event("minglos-push-change"));
const PUSH_OWNER = "minglos-push-owner";
const owner = () => { try { return localStorage.getItem(PUSH_OWNER); } catch { return null; } };
const setOwner = (uid: string | null) => { try { uid ? localStorage.setItem(PUSH_OWNER, uid) : localStorage.removeItem(PUSH_OWNER); } catch {} };
function supportState(): PushState | null {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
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
  const [state, setState] = useState<PushState>("unknown"), [busy, setBusy] = useState(pushBusy);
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
  }, [uid, auth.client]);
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
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); setMessage(perm === "denied" ? "Notification permission is blocked. Allow it in your browser or device settings." : "Permission wasn't granted. Tap Enable again when you're ready."); return false; }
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
      setOwner(uid); setState("on"); setMessage(""); return true;
    } catch {
      if (created) { try { await created.unsubscribe(); } catch {} }
      if (active.current === uid) {
        setOwner(null); setState("off");
        setMessage(stage === "worker" ? "The notification service couldn't start. Reload Minglos and try again."
          : stage === "server" ? "The device couldn't be registered with Minglos. Check your connection and tap Enable again."
          : stage === "subscribe" ? "The browser couldn't create a push subscription. Check site permissions and internet access, then retry."
          : "The browser couldn't request permission. Open Minglos in Safari or Chrome and try again.");
      }
      return false;
    } finally { pushBusy = false; pushChanged(); }
  }, [auth.client, auth.session, uid]);
  const disable = useCallback(async () => {
    if (pushBusy || !uid || !auth.client) return false;
    pushBusy = true; ++generation.current; setMessage(""); pushChanged();
    try { return await disconnectDevicePush(auth.client); }
    finally { pushBusy = false; pushChanged(); }
  }, [auth.client, uid]);
  return { state, busy, message, enable, disable, refresh, syncExisting: refresh };
}

const fmt = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export function NotificationsSheet({ open, onClose, n }: { open: boolean; onClose: () => void; n: ReturnType<typeof useNotifications> }) {
  const push = usePushToggle();
  const [onlyUnread,setOnlyUnread]=useState(false);
  const [today,setToday]=useState(()=>Date.now());
  useEffect(()=>{
    if(!open) return;
    setOnlyUnread(false); setToday(Date.now());
    const timer=window.setInterval(()=>setToday(Date.now()),60000);
    return ()=>window.clearInterval(timer);
  },[open]);
  const [pushError, setPushError] = useState("");
  useEffect(() => { if (open) { setPushError(""); n.reload(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onClose={onClose} title="Notifications">
      <div className="nt">
        {pushError && <p role="alert">{push.message || pushError}</p>}
        {n.error && <p role="alert">{n.error} <button type="button" className="linkish" onClick={() => n.reload()}>Retry</button></p>}
        {(push.state === "off" || push.state === "error") && <button className="btn btn-sun btn-sm btn-block" disabled={push.busy} onClick={async () => { setPushError(""); if (!await push.enable()) setPushError("Couldn’t enable phone alerts. Check browser permissions and your connection, then retry."); }}>📲 Turn on phone alerts</button>}
        {push.state === "on" && <p className="muted" style={{ fontSize: 13 }}>📲 Phone alerts are on for this device.</p>}
        {push.state === "on" && <button className="linkish" type="button" disabled={push.busy} onClick={async () => { if (!await push.disable()) window.alert("Couldn’t turn off alerts. Please retry."); }}>Turn off on this device</button>}
        {push.state === "denied" && <p className="muted" style={{ fontSize: 13 }}>Alerts are blocked. Allow notifications for this site in your browser settings.</p>}
        {push.state === "install" && <p className="muted" style={{ fontSize: 13 }}>On iPhone or iPad, open Minglos in Safari → Share → Add to Home Screen. Launch the app and enable alerts in Profile.</p>}
        {push.state === "unsupported" && <p className="muted" style={{ fontSize: 13 }}>This browser does not support phone alerts. You can still receive updates here in Notifications.</p>}
        {n.list.length > 0 && <div style={{ display: "flex", justifyContent: "flex-end", gap: 14 }}>
          {n.unread > 0 && <button className="linkish" style={{ fontSize: 13 }} onClick={() => n.markRead(null)}>Mark all read</button>}
          <button className="linkish" style={{ fontSize: 13 }} onClick={() => { if (window.confirm("Clear all your notifications?")) n.clearAll(); }}>Clear notifications</button>
        </div>}
        {!n.list.length ? <p className="muted" style={{ textAlign: "center", padding: "20px 0" }}>No notifications yet. We&apos;ll tell you here when your seat is confirmed.</p> : (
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
              <Link href={safeReturnPath((x.link || "/saved/").replace(/^\/meetra(?=\/)/, ""), "/saved/")} onClick={() => { if (!x.read_at) n.markRead([x.id]); onClose(); }}>
                <b>{!x.read_at && <span className="sr">Unread </span>}{x.title}</b><span>{x.body}</span><small>{fmt(x.created_at)} · {x.link ? "View details" : "View plans"} →</small>
              </Link>
            </li>
          ))}</ul></section> : null;
          })}
          </>
        )}
        <button type="button" className="btn btn-white btn-sm btn-block nt-done" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}
