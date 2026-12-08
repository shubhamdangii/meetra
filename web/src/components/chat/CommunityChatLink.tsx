"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";

export const chatHref = (ref: string) => "/chat/?id=" + encodeURIComponent(ref);
export type RoomSummary = { plan_ref: string; title: string; closes_at: string; can_send: boolean; unread: number };

export function CommunityChatLink({ planRef }: { planRef: string }) {
  const { client, session } = useAuth();
  const uid = session?.user.id;
  const [room, setRoom] = useState<{ key: string; data: RoomSummary } | null>(null);
  const key = uid + ":" + planRef;
  useEffect(() => {
    if (!client || !uid) return;
    let active = true;
    const load = async () => {
      const { data, error } = await client.rpc("community_rooms");
      if (active) {
        const match = !error && (data as RoomSummary[] | null)?.find(r => r.plan_ref === planRef);
        setRoom(match ? { key, data: match } : null);
      }
    };
    void load();
    const timer = setInterval(load, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [client, uid, key, planRef]);
  if (!uid || room?.key !== key) return null;
  return <Link className="btn btn-white btn-sm" href={chatHref(planRef)}>💬 Community chat{room.data.unread ? ` (${room.data.unread} unread)` : ""}{!room.data.can_send ? " · Read-only" : ""}</Link>;
}
