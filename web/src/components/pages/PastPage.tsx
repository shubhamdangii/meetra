"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DiaryCards, DiaryView, useHostedMemories } from "../Diary";
import { useApp } from "../AppProvider";
import { CityScope } from "../CityScope";
import { selectPastHighlights } from "@/lib/pastHighlights";
import { cityName } from "@/lib/events";
import { Empty, MemoryGridSkeleton } from "../ui";

export default function PastPage() {
  // /past/?diary=<plan> opens one photo diary
  const params = useSearchParams();
  const diary = params.get("diary");
  if (diary) return <div className="wrap"><DiaryView key={diary} planRef={diary} /></div>;
  return <PastList requestedCity={params.get("city")} />;
}

function PastList({ requestedCity }: { requestedCity: string | null }) {
  const { city } = useApp();
  const selectedCity = requestedCity && /^[a-z0-9-]+$/.test(requestedCity) && requestedCity !== "all" ? requestedCity : city;
  if (!selectedCity) return <div className="wrap"><MemoryGridSkeleton count={6} /></div>;
  return <CityScope targetCity={selectedCity}><CityPastList key={selectedCity} city={selectedCity} /></CityScope>;
}

function CityPastList({ city }: { city: string }) {
  const { rows: memories, loading, error, reload } = useHostedMemories(city, true);
  const visible = city === "ahmedabad" ? selectPastHighlights(memories ?? [], city).albums : memories ?? [];
  return (
    <div className="wrap">
      <section className="page-hero">
        <span className="eyebrow">Past nights</span>
        <h1>Past <span className="serif">experiences.</span></h1>
        <p>{city === "ahmedabad" ? "Browse photos from real meetups in Ahmedabad and Gandhinagar." : "Browse previous meetup listings and shared memories. Photos and guest feedback appear when available."}</p>
      </section>
      <section className="past-memories" data-ui-polish="past">
        <div className="group-head"><h3>{city ? `Past meetup archive · ${cityName(city)}` : "Past meetup archive"}</h3><span>{loading ? "Loading…" : error ? "Unavailable" : `${visible.length} event${visible.length === 1 ? "" : "s"}`}</span></div>
        {error ? <div role="alert"><p>{error}</p><button className="btn btn-white" onClick={reload}>Retry</button></div> : loading ? <MemoryGridSkeleton count={6} /> : visible.length
          ? <DiaryCards rows={visible} />
          : <Empty title="No past events yet.">{city === "ahmedabad" ? "Meetup photos will appear here when shared." : "Past approved meetup listings will appear here."}</Empty>}
      </section>
      <div className="past-host-invite"><span className="eyebrow">Make the next memory</span><h2>Want to host one too?</h2><p>Bring an idea. We’ll help you bring people together.</p><Link className="btn btn-ink" href="/host/">Host a meetup →</Link></div>
    </div>
  );
}
