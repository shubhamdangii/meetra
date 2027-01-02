"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DiaryCards, DiaryView, PastListingRows, useHostedMemories } from "../Diary";
import { useApp } from "../AppProvider";
import { CityScope } from "../CityScope";
import { selectPastHighlights } from "@/lib/pastHighlights";
import { usePhoneLayout } from "@/lib/usePhoneLayout";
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
  const phone = usePhoneLayout();
  const { albums, listings: previous } = selectPastHighlights(memories ?? [], city);
  const listings = phone ? [] : previous;
  const total = albums.length + listings.length;
  return (
    <div className="wrap">
      <section className="page-hero">
        <span className="eyebrow">Past nights</span>
        <h1>Past <span className="serif">experiences.</span></h1>
        <p>{phone ? "Relive meetups through photos shared after each event." : "Browse previous meetup listings and shared memories. Photos and guest feedback appear when available."}</p>
      </section>
      <section className="past-memories" data-ui-polish="past">
        <div className="group-head"><h3>{city ? `Past meetup archive · ${cityName(city)}` : "Past meetup archive"}</h3><span>{loading ? "Loading…" : error ? "Unavailable" : `${total} event${total === 1 ? "" : "s"}`}</span></div>
        {error ? <div role="alert"><p>{error}</p><button className="btn btn-white" onClick={reload}>Retry</button></div> : loading ? <MemoryGridSkeleton count={6} /> : total
          ? <>
              {albums.length > 0 ? <section aria-label="Meetup photo albums"><h3>Photo albums</h3><DiaryCards rows={albums} /></section> : <p>No public meetup photos yet.</p>}
              {listings.length > 0 && <section aria-label="Past meetup listings" style={{marginTop: 24}}><h3>Past meetup listings</h3><p>These are previous approved event listings without shared photos.</p><PastListingRows rows={listings} /></section>}
            </>
          : <Empty title={phone ? "No event photos yet." : "No past events yet."}>{phone ? "Photos from completed meetups will appear here once shared." : "Past approved meetup listings and photos will appear here."}</Empty>}
      </section>
      <div className="past-host-invite"><span className="eyebrow">Make the next memory</span><h2>Want to host one too?</h2><p>Bring an idea. We’ll help you bring people together.</p><Link className="btn btn-ink" href="/host/">Host a meetup →</Link></div>
    </div>
  );
}
