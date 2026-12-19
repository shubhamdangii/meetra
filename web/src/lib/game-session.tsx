"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type SetStateAction } from "react";

const Scope = createContext("");
const prefix = (id: string) => `minglos-round:v1:${id}:`;

export function clearGameRound(id: string) {
  try { Object.keys(sessionStorage).filter(k => k.startsWith(prefix(id))).forEach(k => sessionStorage.removeItem(k)); } catch { /* private browsing */ }
}

export function GameSession({ id, children, intro }: { id: string; children: ReactNode; intro?: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? <Scope.Provider value={prefix(id)}>{children}</Scope.Provider> : <>{intro}<div role="status" aria-label="Getting your table ready" style={{ minHeight: 300 }}><p>Getting your table ready…</p><div className="skeleton" aria-hidden="true" style={{ height: 180, borderRadius: 16, marginBlock: 16 }} /><div className="skeleton" aria-hidden="true" style={{ height: 48, maxWidth: 240, borderRadius: 12 }} /></div></>;
}

/** Tab-local round recovery. Keep private reveal flags out of saved state. */
export function useGameState<T>(key: string, initial: T | (() => T)) {
  const scope = useContext(Scope), storageKey = scope + key;
  const [value, setValue] = useState<T>(() => {
    const fallback = typeof initial === "function" ? (initial as () => T)() : initial;
    try {
      const raw = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (!raw || raw.v !== 1 || !Number.isFinite(raw.at) || Date.now() - raw.at > 12 * 60 * 60 * 1000) { sessionStorage.removeItem(storageKey); return fallback; }
      const saved = raw.value;
      if (fallback !== null && (typeof saved !== typeof fallback || Array.isArray(saved) !== Array.isArray(fallback))) { sessionStorage.removeItem(storageKey); return fallback; }
      return saved as T;
    } catch { return fallback; }
  });
  const current = useRef(value);
  const save = useCallback((next: SetStateAction<T>) => {
    const updated = typeof next === "function" ? (next as (p: T) => T)(current.current) : next;
    current.current = updated;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ v: 1, at: Date.now(), value: updated })); } catch { /* game still works */ }
    setValue(updated);
  }, [storageKey]);
  // Persist initial random orders too, so reload cannot silently re-deal roles/cards.
  useEffect(() => { try { if (!sessionStorage.getItem(storageKey)) sessionStorage.setItem(storageKey, JSON.stringify({ v: 1, at: Date.now(), value: current.current })); } catch { /* optional storage */ } }, [storageKey]);
  return [value, save] as const;
}
