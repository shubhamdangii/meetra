"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "../AuthProvider";
import styles from "./chat.module.css";

export const chatHref = (ref: string) => "/chat/?id=" + encodeURIComponent(ref);
export type RoomSummary = { plan_ref: string; title: string; closes_at: string; can_send: boolean; unread: number };

type Listener = (rooms: RoomSummary[]) => void;
type Feed = { listeners: Set<Listener>; rooms: RoomSummary[]; timer: ReturnType<typeof setInterval>; dispose: () => void };
const feeds = new WeakMap<SupabaseClient, Map<string, Feed>>();

// One permission-filtered room list per signed-in user, rather than one network poll per event card.
function subscribeRooms(client: SupabaseClient, uid: string, listener: Listener) {
  let byUser = feeds.get(client);
  if (!byUser) { byUser = new Map(); feeds.set(client, byUser); }
  let feed = byUser.get(uid);
  if (!feed) {
    let active = true, running = false;
    const listeners = new Set<Listener>();
    const load = async () => {
      if (!active || running || document.hidden) return;
      running = true;
      try {
        const { data, error } = await client.rpc("community_rooms");
        if (!active) return;
        next.rooms = !error && Array.isArray(data) ? data as RoomSummary[] : [];
      } catch { if (active) next.rooms = []; }
      finally { running = false; }
      if (active) for (const notify of listeners) notify(next.rooms);
    };
    const wake = () => { if (!document.hidden) void load(); };
    const next: Feed = { listeners, rooms: [], timer: setInterval(load, 30000), dispose: () => {
      active = false; clearInterval(next.timer); document.removeEventListener("visibilitychange", wake);
    } };
    document.addEventListener("visibilitychange", wake);
    feed = next; byUser.set(uid, feed); void load();
  }
  const current = feed;
  current.listeners.add(listener); listener(current.rooms);
  return () => {
    current.listeners.delete(listener);
    if (!current.listeners.size) { current.dispose(); byUser.delete(uid); }
  };
}

function ChatIcon() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l2-4.4a8.5 8.5 0 1 1 15-4.1Z"/><path d="M9 10h7M9 14h4"/></svg>;
}
export function CommunityChatLink({ planRef }: { planRef: string }) {
  const { client, session } = useAuth();
  const uid = session?.user.id;
  const [room, setRoom] = useState<{ client: SupabaseClient; key: string; data: RoomSummary } | null>(null);
  const key = uid + ":" + planRef;
  useEffect(() => {
    if (!client || !uid) return;
    return subscribeRooms(client, uid, rooms => {
      const match = rooms.find(r => r.plan_ref === planRef);
      setRoom(match ? { client, key, data: match } : null);
    });
  }, [client, uid, key, planRef]);
  if (!uid || room?.key !== key || room.client !== client) return null;
  const { unread, can_send } = room.data;
  return <Link className={styles.entryLink} href={chatHref(planRef)} aria-label={`${can_send ? "Community chat" : "Read chat"}${unread ? `, ${unread} unread` : ""}${can_send ? "" : ", read-only"}`}><ChatIcon /><span>{can_send ? "Community chat" : "Read chat"}</span>{unread > 0 && <span className={styles.badge} aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}</Link>;
}

export function CommunityChatsLink() {
  return <Link className={styles.entryLink} href="/chat/"><ChatIcon /> All community chats</Link>;
}
