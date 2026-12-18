"use client";
import { recordConversionVisit } from "@/lib/conversion-attribution";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { analyticsPageGroup } from "@/lib/site-analytics-routes";
import { clsWindow, reportSiteMetric as report, searchReferral } from "@/lib/search-analytics";
const enabled = process.env.NEXT_PUBLIC_APP_ENV === "staging" || process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED === "true";
let lastPath = "", initialVitals = false;
type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean };
export function SiteAnalytics() {
  const pathname = usePathname() ?? "/";
  useEffect(() => {
    if (!enabled) return;
    const route = analyticsPageGroup(pathname);
    if (!route || document.visibilityState !== "visible") { lastPath = ""; return; }
    if (!["plans","profile"].includes(route)) recordConversionVisit(pathname);
    const firstRoute = !initialVitals;
    initialVitals = true;
    if (lastPath !== pathname) { lastPath = pathname; report(route,"page_view"); }
    if (firstRoute) { const source = searchReferral(document.referrer); if (source) report(route,source); }
    let lcp = 0, interaction = 0;
    const collectLcp = (entries: PerformanceEntry[]) => { for (const entry of entries) lcp = Math.max(lcp, entry.startTime); };
    const collectInteraction = (entries: PerformanceEntry[]) => { for (const entry of entries) if ((entry as PerformanceEntry & {interactionId?:number}).interactionId) interaction = Math.max(interaction, entry.duration); };
    const shifts: Shift[] = [];
    let lcpObserver: PerformanceObserver | undefined, interactionObserver: PerformanceObserver | undefined, shiftObserver: PerformanceObserver | undefined;
    if (firstRoute) {
      try { lcpObserver = new PerformanceObserver(list => collectLcp(list.getEntries())); lcpObserver.observe({type:"largest-contentful-paint",buffered:true}); } catch {}
      try { shiftObserver = new PerformanceObserver(list => { shifts.push(...list.getEntries() as Shift[]); }); shiftObserver.observe({type:"layout-shift",buffered:true}); } catch {}
    }
    try { interactionObserver = new PerformanceObserver(list => collectInteraction(list.getEntries())); interactionObserver.observe({type:"event",durationThreshold:40} as PerformanceObserverInit); } catch {}
    let sent = false;
    const flush = () => { if (sent) return; sent = true; if (lcpObserver) collectLcp(lcpObserver.takeRecords()); if (interactionObserver) collectInteraction(interactionObserver.takeRecords()); if (lcp) report(route,"lcp_ms",lcp); if (interaction) report(route,"interaction_ms",interaction); if (shiftObserver) { shifts.push(...shiftObserver.takeRecords() as Shift[]); report(route,"cls_milli",clsWindow(shifts)*1000); } };
    const visibility = () => { if(document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide",flush);document.addEventListener("visibilitychange",visibility);
    return () => { flush(); lcpObserver?.disconnect(); interactionObserver?.disconnect(); shiftObserver?.disconnect(); window.removeEventListener("pagehide",flush); document.removeEventListener("visibilitychange",visibility); };
  },[pathname]);
  return null;
}
