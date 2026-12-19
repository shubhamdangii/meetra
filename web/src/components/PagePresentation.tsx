"use client";
import { useLayoutEffect, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { useApp } from "./AppProvider";
import styles from "./PagePresentation.module.css";

const DATA_ROUTES = /^\/(?:$|events(?:\/|$)|e\/|event(?:\/|$)|swipe(?:\/|$)|discover(?:\/|$)|explore(?:\/|$)|plans(?:\/|$)|past(?:\/|$)|saved(?:\/|$)|host(?:\/|$)|hosts(?:\/|$)|host-profile(?:\/|$)|admin(?:\/|$)|meetups(?:\/|$))/;

/**
 * One presentation boundary, not a network barrier: children stay mounted and
 * fetch in parallel. Only the initial essential state of each route is gated.
 * Background refreshes, live game rooms and lazy off-screen photos are not blocked.
 */
export function PagePresentation({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  const auth = useAuth();
  const { ready, cityResolved, customLoaded } = useApp();
  const coreReady = ready && auth.ready && cityResolved && (!DATA_ROUTES.test(path) || customLoaded);
  // The public homepage already has a complete static hero. Keep all other route gates.
  const [presented, setPresented] = useState<string | null>(() => path === "/" ? "/" : null);
  const [hydrated, setHydrated] = useState(false);
  const [slow, setSlow] = useState(false);
  const pending = presented !== path;

  useLayoutEffect(() => { setHydrated(true); }, []);
  useEffect(() => {
    setSlow(false);
    if (!pending) return;
    const timeout = window.setTimeout(() => setSlow(true), 10000);
    return () => window.clearTimeout(timeout);
  }, [path, pending]);

  useLayoutEffect(() => {
    if (!pending || !coreReady) return;
    let alive = true;
    let timer = 0;
    let frame = 0;
    const main = document.getElementById("main");
    const refresh = () => {
      if (!alive) return;
      window.clearTimeout(timer);
      // A page explicitly marks its initial essential query, not background actions.
      const waiting = Array.from(main?.querySelectorAll<HTMLElement>('[data-page-pending="true"]') ?? [])
        .some(node => node.getClientRects().length > 0);
      // Only wait for eagerly requested pictures in the current viewport.
      const picturePending = Array.from(main?.querySelectorAll<HTMLImageElement>("img") ?? []).some(img => {
        if (img.loading === "lazy" || img.complete) return false;
        const rect = img.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0;
      });
      if (main?.childElementCount && !waiting && !picturePending) {
        setPresented(path);
        return;
      }
      timer = window.setTimeout(refresh, 80);
    };
    // Check synchronously when the route already has everything it needs.
    refresh();
    const observer = new MutationObserver(() => {
      if (!alive) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    });
    if (main) observer.observe(main, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-page-pending"] });
    return () => { alive = false; observer.disconnect(); window.clearTimeout(timer); cancelAnimationFrame(frame); };
  }, [path, pending, coreReady]);

  return <>
    <noscript><style>{`.${styles.frame}{visibility:visible!important}.${styles.screen}{display:none!important}`}</style></noscript>
    <div className={styles.frame} data-presenting={pending ? "true" : undefined} inert={hydrated && pending ? true : undefined} aria-hidden={hydrated && pending ? true : undefined}>
      {children}
    </div>
    {pending && <div className={styles.screen} role="status" aria-live="polite" aria-label="Loading Minglos">
      <img src={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/brand/compact.webp"} alt="Minglos" width={128} height={60} />
      <span className={styles.progress} aria-hidden="true"><i /></span>
      {slow ? <div className={styles.actions}>
        <p>This is taking a little longer than expected.</p>
        <button type="button" className="btn btn-sun" onClick={() => location.reload()}>Retry</button>
        <button type="button" className="btn btn-white" onClick={() => setPresented(path)}>Continue to page</button>
      </div> : <span className={styles.note}>Loading your page…</span>}
    </div>}
  </>;
}
