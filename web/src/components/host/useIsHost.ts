"use client";
// Host identity is cached per account; no private host data is retained by this hook.
import { createElement, Fragment, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "../AuthProvider";
import { hostIdentity, NO_HOST, type HostIdentity } from "@/lib/hostNavigation";
const FRESH_MS = 60_000;
const cache = new Map<string, { at: number; role: boolean | undefined; p: Promise<HostIdentity> }>();

export function useHostIdentity(): HostIdentity | undefined {
  const auth = useAuth();
  const uid = auth.session?.user.id;
  const role = auth.me?.is_host;
  const [result, setResult] = useState<{ uid: string; role: boolean | undefined; identity: HostIdentity }>();
  useEffect(() => {
    if (!auth.ready || !auth.client || !uid) return;
    let alive = true;
    let version = 0;
    const ask = () => {
      const request = ++version;
      const hit = cache.get(uid);
      if (!hit || hit.role !== role || Date.now() - hit.at >= FRESH_MS) {
        cache.set(uid, { at: Date.now(), role, p: Promise.resolve(auth.client!.rpc("my_host")).then(({data,error}) => error ? NO_HOST : hostIdentity(data), () => NO_HOST) });
      }
      cache.get(uid)!.p.then(identity => { if (alive && request === version) setResult({ uid, role, identity }); });
    };
    ask();
    const onShow = () => { if (document.visibilityState === "visible") ask(); };
    const timer = setInterval(onShow, FRESH_MS);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", onShow); window.removeEventListener("focus", onShow); };
  }, [auth.ready, auth.client, uid, role]);
  if (!auth.ready) return undefined;
  if (!uid || !auth.client) return NO_HOST;
  return result?.uid === uid && result.role === role ? result.identity : undefined;
}

export function useHostStatus(): HostIdentity["status"] | undefined {
  return useHostIdentity()?.status;
}
export function useIsHost(): boolean {
  return useHostStatus() === "active";
}
export function NotHost({ children }: { children: ReactNode }) {
  const st = useHostStatus();
  return st === "none" ? createElement(Fragment, null, children) : null;
}
