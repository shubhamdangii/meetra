"use client";
// Member notifications (seat approved, waitlisted, checked in…; admins also get approval requests).
// Loads once, then listens live (Supabase Realtime). A new one pops a toast on any page.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { useAuth } from "./AuthProvider";
import { burst, buzz } from "./fx";
import { Modal } from "./admin/shared";
import { CONFIG } from "@/lib/config";

export type Note = { id: number; kind: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string };
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const b64ToBytes = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

export function useNotifications() {
  const auth = useAuth(); const { toast } = useApp();
  const [list, setList] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);   // the real number of unread notifications, not just the ones in the list below (which shows the latest 30)
  const uid = auth.me?.id;
  const loadCount = useCallback(async () => {
    if (!auth.client || !uid) { setUnread(0); return; }
    const { count } = await auth.client.from("admin_notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    setUnread(count ?? 0);
  }, [auth.client, uid]);
  const load = useCallback(async () => {
    if (!auth.client || !uid) { setList([]); return; }
    const { data } = await auth.client.from("admin_notifications").select("*").order("created_at", { ascending: false }).limit(30);
    setList((data as Note[]) ?? []);
    loadCount();
  }, [auth.client, uid, loadCount]);
  useEffect(() => { load(); }, [load]);
  const toastRef = useRef(toast); toastRef.current = toast;
  useEffect(() => {
    if (!auth.client || !uid) return;
    const ch = auth.client.channel(`notes-${uid}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "admin_notifications", filter: `user_id=eq.${uid}` }, (p) => {
        const n = p.new as Note;
        setList((l) => [n, ...l.filter((x) => x.id !== n.id)].slice(0, 30));
        loadCount();
        toastRef.current(n.title);
        if (/approved|checked_in/.test(n.kind)) { buzz(60); burst(innerWidth / 2, innerHeight / 3, ["🎉", "✨", "💜", "🥳"], 18); }
      })
      .subscribe();
    return () => { auth.client?.removeChannel(ch); };
  }, [auth.client, uid, loadCount]);
  const markRead = async (ids: number[] | null) => {
    await auth.client?.rpc("admin_notifications_mark_read", { p_ids: ids });
    setList((l) => l.map((n) => (ids === null || ids.includes(n.id) ? { ...n, read_at: n.read_at ?? new Date().toISOString() } : n)));
    loadCount();
  };
  const clearAll = async () => {
    const { error } = await auth.client!.rpc("clear_my_notifications");
    if (!error) { setList([]); loadCount(); }
  };
  return { list, unread, reload: load, markRead, clearAll };
}

export type PushState = "unknown" | "on" | "off" | "unsupported" | "denied";
export function usePushToggle() {
  const auth = useAuth();
  const [state, setState] = useState<PushState>("unknown");
  const refresh = useCallback(async (): Promise<PushState> => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !CONFIG.vapidPublicKey) { setState("unsupported"); return "unsupported"; }
      if (Notification.permission === "denied") { setState("denied"); return "denied"; }
      const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription();
      const next = sub ? "on" : "off"; setState(next); return next;
    } catch { setState("unsupported"); return "unsupported"; }
  }, []);
  const syncExisting = useCallback(async () => {
    try {
      if (!auth.client || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || Notification.permission !== "granted") return;
      const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription();
      if (!sub) { setState("off"); return; }
      const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) return;
      const { error } = await auth.client.rpc("save_push_sub", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
      setState(error ? "off" : "on");
    } catch { setState("unsupported"); }
  }, [auth.client]);
  useEffect(() => { refresh().then((s) => { if (s === "on") syncExisting(); }); }, [refresh, syncExisting, auth.me?.id]);
  const enable = useCallback(async () => {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window) || !CONFIG.vapidPublicKey || !auth.client) { setState("unsupported"); return false; }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return false; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CONFIG.vapidPublicKey) }));
      const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) { setState("off"); return false; }
      const { error } = await auth.client.rpc("save_push_sub", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
      setState(error ? "off" : "on"); return !error;
    } catch { setState("unsupported"); return false; }
  }, [auth.client]);
  const disable = useCallback(async () => {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub && auth.client) {
        const { error } = await auth.client.rpc("remove_my_push_sub", { p_endpoint: sub.endpoint });
        if (error) return false;
        if (!await sub.unsubscribe()) return false;
      }
      await refresh(); return true;
    } catch { return false; }
  }, [auth.client, refresh]);
  return { state, enable, disable, refresh, syncExisting };
}

const fmt = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

export function NotificationsSheet({ open, onClose, n }: { open: boolean; onClose: () => void; n: ReturnType<typeof useNotifications> }) {
  const push = usePushToggle();
  useEffect(() => { if (open) n.reload(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onClose={onClose} title="Notifications">
      <div className="nt">
        {push.state === "off" && <button className="btn btn-sun btn-sm btn-block" onClick={push.enable}>📲 Turn on phone alerts</button>}
        {push.state === "on" && <p className="muted" style={{ fontSize: 13 }}>📲 Phone alerts are on for this device.</p>}
        {push.state === "on" && <button className="linkish" type="button" onClick={async () => { if (await push.disable()) return; }}>Turn off on this device</button>}
        {push.state === "denied" && <p className="muted" style={{ fontSize: 13 }}>Alerts are blocked. Allow notifications for this site in your browser settings.</p>}
        {push.state === "unsupported" && <p className="muted" style={{ fontSize: 13 }}>For phone alerts, add minglos to your home screen (☰ → Get the app) and open it from there.</p>}
        {n.list.length > 0 && <div style={{ display: "flex", justifyContent: "flex-end", gap: 14 }}>
          {n.unread > 0 && <button className="linkish" style={{ fontSize: 13 }} onClick={() => n.markRead(null)}>Mark all read</button>}
          <button className="linkish" style={{ fontSize: 13 }} onClick={() => { if (window.confirm("Clear all your notifications?")) n.clearAll(); }}>Clear notifications</button>
        </div>}
        {!n.list.length ? <p className="muted" style={{ textAlign: "center", padding: "20px 0" }}>No notifications yet. We&apos;ll tell you here when your seat is confirmed.</p> : (
          <ul>{n.list.map((x) => (
            <li key={x.id} className={x.read_at ? "" : "new"}>
              <Link href={(x.link || "/saved/").replace(/^\/meetra/, "")} onClick={() => { if (!x.read_at) n.markRead([x.id]); onClose(); }}>
                <b>{x.title}</b><span>{x.body}</span><small>{fmt(x.created_at)}</small>
              </Link>
            </li>
          ))}</ul>
        )}
        <button type="button" className="btn btn-white btn-sm btn-block nt-done" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}
