"use client";
// Is the logged-in member a host? (cached per login so menus don't re-ask)
import { createElement, Fragment, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "../AuthProvider";

type HostStatus = "none" | "active" | "inactive";
// answers are kept for one minute only, so a host who is removed (or added) sees it on the next visit
const cache = new Map<string, { at: number; p: Promise<HostStatus> }>();
const FRESH_MS = 60_000;

/** "active" / "inactive" host profile, "none", or undefined while loading. */
export function useHostStatus(): HostStatus | undefined {
  const auth = useAuth();
  const uid = auth.session?.user.id;
  const [st, setSt] = useState<HostStatus | undefined>(undefined);
  useEffect(() => {
    if (!auth.ready) return;
    if (!auth.client || !uid) { setSt("none"); return; }
    let alive = true;
    const ask = () => {
      const hit = cache.get(uid);
      if (!hit || Date.now() - hit.at > FRESH_MS) cache.set(uid, { at: Date.now(), p: Promise.resolve(auth.client!.rpc("my_host")).then(({ data, error }) =>
        error || !data ? "none" : (data as { status?: string }).status === "active" ? "active" : "inactive", () => "none" as const) });
      cache.get(uid)!.p.then((v) => { if (alive) setSt(v); });
    };
    ask();
    const onShow = () => { if (document.visibilityState === "visible") ask(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { alive = false; document.removeEventListener("visibilitychange", onShow); };
  }, [auth.ready, auth.client, uid]);
  return st;
}

/** An active host (can add plans). */
export function useIsHost(): boolean {
  return useHostStatus() === "active";
}

/** Renders its children only for people who aren't hosts yet (hides every "Become a host" entry point). */
export function NotHost({ children }: { children: ReactNode }) {
  const st = useHostStatus();
  return st === "none" ? createElement(Fragment, null, children) : null;
}
