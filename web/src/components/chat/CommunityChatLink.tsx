"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "../AuthProvider";

export const chatHref = (ref: string) => "/chat/?id=" + encodeURIComponent(ref);
export type RoomSummary = { plan_ref: string; title: string; closes_at: string; can_send: boolean; unread: number };

type Listener = (rooms: RoomSummary[]) => void;
type Feed = { listeners: Set<Listener>; rooms: RoomSummary[]; timer: ReturnType<typeof setInterval>; dispose: () => void };
const feeds = new WeakMap<SupabaseClient, Map<string, Feed>>();

// The RPC already applies server-side membership rules. Share its result only
// within the same authenticated client and account, and release it on unmount.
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
      active = false; next.rooms = []; clearInterval(next.timer); document.removeEventListener("visibilitychange", wake);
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
  return <Link prefetch={false} className="btn btn-white btn-sm" href={chatHref(planRef)}>💬 Community chat{room.data.unread ? ` (${room.data.unread} unread)` : ""}{!room.data.can_send ? " · Read-only" : ""}</Link>;
}
