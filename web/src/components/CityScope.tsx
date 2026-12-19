"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useApp } from "./AppProvider";
import { cityLabel } from "@/lib/cities";
import { matchesBrowsingCity } from "@/lib/browsing-city";
import { PageContentSkeleton } from "./ui";

export function CityMismatch({ targetCity, subject = "event" }: { targetCity: string; subject?: "event" | "collection" | "memory" }) {
  const { city, cities, setCity, toast } = useApp();
  const target = cities.find(c => c.slug === targetCity && c.is_live);
  const label = target?.name ?? cityLabel(targetCity);
  const current = cityLabel(city);
  return <section className="wrap page-hero" style={{ paddingBlock: "clamp(28px, 6vw, 64px)", minHeight: 280 }}>
    <div role="status" style={{ maxWidth: 560, marginInline: "auto", border: "1px solid rgba(48,68,4,.18)", borderRadius: 24, padding: "clamp(20px, 4vw, 36px)" }}>
      <span className="eyebrow">📍 Change location</span>
      <h1 style={{ fontSize: "clamp(25px, 4vw, 36px)", marginBlock: "12px 10px" }}>This {subject} is in {label}</h1>
      <p style={{ margin: 0, lineHeight: 1.55 }}>You’re browsing {current || "another city"}. {target ? `Switch to ${label} to view this ${subject}.` : "This location is not currently available for browsing."}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 24 }}>
        {target && <button type="button" className="btn btn-sun" onClick={() => { setCity(targetCity, { stayOnPage: true }); toast(`Now browsing ${label}`); }}>Switch to {label}</button>}
        <Link className="btn btn-white" href="/events/">Explore {current || "your city"}</Link>
      </div>
    </div>
  </section>;
}

// The original static summary remains available to no-JS readers; interactive
// visitors only see the listing after the persisted browsing city is resolved.
export function CityScope({ targetCity, children, subject = "collection" }: { targetCity: string; children: ReactNode; subject?: "collection" | "memory" }) {
  const { ready, city, catalogError } = useApp();
  if (!city && catalogError) return <section className="wrap page-hero" role="alert"><h1>Locations couldn’t load</h1><button className="btn btn-sun" onClick={() => location.reload()}>Retry</button></section>;
  if (!ready || !city) return <><noscript>{children}</noscript><div className="wrap" style={{ padding: "32px 0 60px" }}><PageContentSkeleton /></div></>;
  if (!matchesBrowsingCity(city, targetCity)) return <CityMismatch targetCity={targetCity} subject={subject} />;
  return <>{children}</>;
}
