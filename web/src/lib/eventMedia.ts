"use client";
// Event photos uploaded from the UI, the exact Google Maps location, and "who's coming".
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import { MAX_ORIGINAL_MB, compressImage } from "./imageCompress";

/* ---------- uploaded photos per event type ---------- */
type Uploads = Record<string, string[]>;
let uploadsCache: Promise<Uploads> | null = null;
const listeners = new Set<(u: Uploads) => void>();

function loadUploads(force = false): Promise<Uploads> {
  if (!uploadsCache || force) {
    uploadsCache = (async () => {
      const sb = getSupabase(); if (!sb) return {};
      const { data, error } = await sb.from("event_type_images").select("event_type,url").order("created_at", { ascending: false }).limit(1000);
      if (error) throw error;
      const out: Uploads = {};
      for (const r of (data ?? []) as { event_type: string; url: string }[]) (out[r.event_type] ??= []).push(r.url);
      return out;
    })().catch((e) => { uploadsCache = null; throw e; });
  }
  return uploadsCache;
}

/** Photos added from the UI, by event type. Updates everywhere right after a new upload. */
export function useTypeUploads(enabled = true): Uploads {
  const [u, setU] = useState<Uploads>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadUploads().then((x) => { if (alive) setU(x); }, () => {});
    const fn = (x: Uploads) => { if (alive) setU(x); };
    listeners.add(fn);
    return () => { alive = false; listeners.delete(fn); };
  }, [enabled]);
  return u;
}

/** Originals up to this size are accepted; photos are resized to max 1280 px and target 120 KB. */
export const MAX_PHOTO_MB = MAX_ORIGINAL_MB;

/** Checks, uploads and registers one photo for an event type. Returns its public URL. */
export async function uploadEventImage(client: SupabaseClient, eventType: string, file: File): Promise<string> {
  if (!eventType) throw new Error("Pick the event type first");
  const small = await compressImage(file, "event");
  const slug = eventType.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
  const path = `${slug}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${small.ext}`;
  const up = await client.storage.from("event-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000" });
  if (up.error) throw new Error(up.error.message);
  const url = client.storage.from("event-media").getPublicUrl(path).data.publicUrl;
  const { error } = await client.rpc("add_event_image", { p_type: eventType, p_url: url });
  if (error) throw new Error(error.message);
  const fresh = await loadUploads(true).catch(() => null);
  if (fresh) listeners.forEach((fn) => fn(fresh));
  return url;
}

/** Upload one event cover without registering it as a shared event-type photo. */
export async function uploadEventCover(client: SupabaseClient, file: File) {
  const small = await compressImage(file, "event");
  const path = `covers/${Date.now()}-${crypto.randomUUID()}.${small.ext}`;
  const { error } = await client.storage.from("event-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return { url: client.storage.from("event-media").getPublicUrl(path).data.publicUrl, beforeKB: small.beforeKB, afterKB: small.afterKB };
}

/** Read actual photos belonging to a completed event, not its event-type gallery. */
export function useCompletedEventPhotos(ref: string | null, enabled: boolean): string[] {
  const [result, setResult] = useState<{ref: string; urls: string[]} | null>(null);
  useEffect(() => {
    if (!ref || !enabled) return;
    const client = getSupabase();
    if (!client) return;
    let active = true;
    void client.from("event_photos").select("url").eq("plan_ref", ref).order("taken_at").limit(60).then(({ data, error }) => {
      if (active && !error) setResult({ref, urls: (data ?? []).map(row => String(row.url))});
    });
    return () => { active = false; };
  }, [ref, enabled]);
  return enabled && result?.ref === ref ? result.urls : [];
}

/** Only event-specific promotional images, never shared type photos. */
export function useEventPreviewPhotos(ref: string | null, enabled: boolean): string[] {
  const [result,setResult]=useState<{ref:string;urls:string[]}|null>(null);
  useEffect(()=>{
    if(!ref||!enabled||!/^x\d+/.test(ref))return;
    const client=getSupabase(); if(!client)return;
    let active=true;
    void client.rpc("event_preview_photos",{p_ref:ref}).then(({data,error})=>{
      if(active&&!error) setResult({ref,urls:((data??[]) as {url:string}[]).map(row=>row.url)});
    });
    return()=>{active=false};
  },[ref,enabled]);
  return enabled&&result?.ref===ref?result.urls:[];
}

/* ---------- exact location ---------- */
export const MAPS_HINT = "A Google Maps link: google.com/maps…, maps.app.goo.gl/… or goo.gl/maps/…";
/** Same rule as the database. */
export const isMapsUrl = (u: string) =>
  /^https:\/\/((www\.)?google\.[a-z.]{2,8}\/maps|maps\.google\.[a-z.]{2,8}\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)[^\s<>"]*$/i.test(u.trim());

/** An embeddable map for links that carry coordinates or a search (short links can only be opened). */
export function mapsEmbed(u: string): string | null {
  try {
    const url = new URL(u);
    const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url.pathname);
    if (at) return `https://maps.google.com/maps?q=${at[1]},${at[2]}&z=16&output=embed`;
    const q = url.searchParams.get("q") || url.searchParams.get("query");
    if (q) return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=16&output=embed`;
    const place = /\/maps\/place\/([^/]+)/.exec(url.pathname);
    if (place) return `https://maps.google.com/maps?q=${encodeURIComponent(decodeURIComponent(place[1]).replace(/\+/g, " "))}&z=16&output=embed`;
  } catch { /* not a URL */ }
  return null;
}

export type EventLocation = { maps_url: string | null; address?: string | null; meeting_point?: string | null; allowed: boolean; has_address?: boolean } | null;
/** The exact spot, only returned by the server for confirmed (and paid) guests, the host and the team. */
export function useEventLocation(client: SupabaseClient | null | undefined, planRef: string | null, enabled = true) {
  const [loc, setLoc] = useState<EventLocation | undefined>(undefined);
  useEffect(() => {
    if (!client || !planRef || !enabled) { setLoc(null); return; }
    let alive = true;
    client.rpc("my_event_location", { p_plan_ref: planRef }).then(({ data, error }) => { if (alive) setLoc(error ? null : (data as EventLocation)); });
    return () => { alive = false; };
  }, [client, planRef, enabled]);
  return loc;
}

/* ---------- who's coming ---------- */
export type Attendees = { count: number; photos: (string | null)[]; people?: number; solo?: number; first_timers?: number; returning?: number; verified?: number };
/** "most are coming solo · 3 first-timers · 2 have been before · 1 verified" (no names, ever). */
export function crowdLine(a: Attendees): string {
  const p = a.people ?? 0; if (!p) return "";
  const bits: string[] = [];
  if ((a.solo ?? 0) * 2 >= p) bits.push(p === 1 ? "coming solo" : "most are coming solo");
  if (a.first_timers) bits.push(`${a.first_timers} first-timer${a.first_timers > 1 ? "s" : ""}`);
  if (a.returning) bits.push(`${a.returning} ${a.returning > 1 ? "have" : "has"} been before`);
  if (a.verified) bits.push(`${a.verified} verified`);
  return bits.join(" · ");
}

/* ---------- seat numbers for cards (batched: one request for all cards on screen) ---------- */
export type PlanCount = { approved_seats: number; waitlisted: number; interested: number; skipped: number | null };
const countCache = new Map<string, PlanCount>();
const countWant = new Set<string>();
const invalidated = new Set<string>();
export function refreshPlanCount(ref: string) {
  countCache.delete(ref);
  if (countFetching.has(ref)) invalidated.add(ref);
  else queueCounts(ref, true);
  countSubs.forEach(fn => fn());
}
const countFetching = new Set<string>();
const countSubs = new Set<() => void>();
let countTimer: ReturnType<typeof setTimeout> | null = null;
let countForce = false;
function queueCounts(ref: string, force = false) {
  if (!ref) return;
  countWant.add(ref); countForce ||= force;
  if (!countTimer) countTimer = setTimeout(flushCounts, 40);
}
function flushCounts() {
  countTimer = null;
  const force = countForce; countForce = false;
  const refs = [...countWant].filter((r) => (force || !countCache.has(r)) && !countFetching.has(r)); countWant.clear();
  const sb = getSupabase(); if (!sb || !refs.length) return;
  for (let offset = 0; offset < refs.length; offset += 300) fetchCounts(refs.slice(offset, offset + 300));
}
function fetchCounts(refs: string[]) {
  const sb = getSupabase();
  if (!sb) return;
  refs.forEach((r) => countFetching.add(r));
  Promise.resolve(sb.rpc("plan_counts", { p_refs: refs })).then(({ data, error }) => {
    if (error) return;
    for (const r of refs) if (!invalidated.has(r) && !countCache.has(r)) countCache.set(r, { approved_seats: 0, waitlisted: 0, interested: 0, skipped: null });
    for (const row of (data ?? []) as (Partial<PlanCount> & { plan_ref: string; approved_seats: number; waitlisted: number; interested: number })[]) {
      if (invalidated.has(row.plan_ref)) continue;
      countCache.set(row.plan_ref, { approved_seats: row.approved_seats, waitlisted: row.waitlisted, interested: row.interested, skipped: typeof row.skipped === "number" ? row.skipped : null });
    }
  }).catch(() => {
    // Keep the last good totals and retry on the next visible refresh.
  }).finally(() => {
    refs.forEach((r) => {
      countFetching.delete(r);
      if (invalidated.delete(r)) queueCounts(r, true);
    });
    countSubs.forEach((fn) => fn());
  });
}
export function usePlanCount(ref: string, enabled: boolean, refreshMs = 0): PlanCount | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const fn = () => bump((x) => x + 1);
    countSubs.add(fn);
    queueCounts(ref, refreshMs > 0);
    if (refreshMs > 0) {
      const refresh = () => { if (document.visibilityState === "visible") queueCounts(ref, true); };
      const interval = setInterval(refresh, refreshMs);
      document.addEventListener("visibilitychange", refresh);
      return () => { countSubs.delete(fn); clearInterval(interval); document.removeEventListener("visibilitychange", refresh); };
    }
    return () => { countSubs.delete(fn); };
  }, [ref, enabled, refreshMs]);
  return enabled ? countCache.get(ref) ?? null : null;
}
export function usePlanCounts(refs: readonly string[], refreshMs = 60_000) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!refs.length) return;
    const changed = () => bump((n) => n + 1);
    const refresh = () => {
      if (!document.hidden) refs.forEach((ref) => queueCounts(ref, true));
    };
    countSubs.add(changed);
    refresh();
    const interval = setInterval(refresh, refreshMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      countSubs.delete(changed);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refs, refreshMs]);
  return countCache as ReadonlyMap<string, PlanCount>;
}
export function useAttendees(planRef: string | null) {
  const [snapshot, setSnapshot] = useState<{ ref: string | null; attendees: Attendees | null; error: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const sb = getSupabase(); if (!sb || !planRef) return;
    let active = true, running = false;
    async function load() {
      if (running || document.hidden) return;
      running = true;
      try {
        const { data, error } = await sb!.rpc("plan_attendees", { p_plan_ref: planRef });
        if (active) setSnapshot({ref:planRef, attendees:error ? null : data as Attendees, error:!!error});
      } catch { if(active) setSnapshot({ref:planRef,attendees:null,error:true}); }
      finally { running=false; }
    }
    void load();
    const timer=setInterval(load,30_000);
    window.addEventListener("focus",load);
    document.addEventListener("visibilitychange",load);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener("focus",load);document.removeEventListener("visibilitychange",load);};
  },[planRef,revision]);
  const current=snapshot?.ref===planRef?snapshot:null;
  return { attendees:current?.attendees??null, error:current?.error??false, reload:()=>setRevision(v=>v+1) };
}

/** Public meeting details of a live event: landmark + meeting point (anyone can see), and whether a private pin/address exists. */
export function useMeetingInfo(client: SupabaseClient | null | undefined, planRef: string | null) {
  const [m, setM] = useState<{ landmark: string | null; meeting_point: string | null; has_pin: boolean } | null>(null);
  useEffect(() => {
    if (!client || !planRef || !planRef.startsWith("x")) { setM(null); return; }
    let alive = true;
    client.rpc("event_meeting_info", { p_plan_ref: planRef }).then(({ data }) => { if (alive) setM(((data as typeof m[]) ?? [])[0] ?? null); });
    return () => { alive = false; };
  }, [client, planRef]);
  return m;
}

