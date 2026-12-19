import { Suspense } from "react";
import {IS_STAGING} from "@/lib/config";
import {readPublicRows} from "@/lib/event-seo.server";
import type { Metadata } from "next";
import Link from "next/link";
import { HOME_DESCRIPTION, SITE_JSON_LD, jsonLd, pageMeta } from "@/lib/seo";
import { CommunityDiscovery } from "@/components/CommunityDiscovery";
import { FamiliarFaces } from "@/components/FamiliarFaces";
import GiftSurprise from "@/components/GiftSurprise";
import WeekendScrollCard from "@/components/WeekendScrollCard";
import PastExperiences from "@/components/PastExperiences";
import { Hosts, HowItWorks, Overheard, LandingDiscovery, LaptopCategories, PriceRows, SwapHero, HomepageTrendingGames, TripBanner } from "@/components/Home";
import { Reveal } from "@/components/ui";
import "./landing-desktop.css";
import { NotHost } from "@/components/host/useIsHost";

const STEPS = [
  ["01", "Pick a plan you'd actually enjoy", "Browse dinners, board games, sunrise treks and quiz nights in your city."],
  ["02", "Request a seat", "Sign in, request a seat and check Your plans for approval. The event page explains any payment required."],
  ["03", "Show up. We handle the awkward bit.", "Once confirmed, check Your plans for venue details and your pass. Check the event page to see whether a host has been assigned."],
];

export const metadata: Metadata = pageMeta({ description: HOME_DESCRIPTION, path: "/" });

export default async function HomePage() {
  // Render the first live city's public cover with the HTML on cold visits.
  // Never include account data or private albums in a static export.
  const cities = IS_STAGING ? await readPublicRows<{slug:string;name:string}>("cities",
    new URLSearchParams({select:"slug,name",is_live:"eq.true",order:"name.asc"})) : [];
  const first=cities[0];
  // Use only public recap keys for first paint. Live settings take over on
  // hydration, including a switch back to automatic after the export.
  const [snapshot]=first ? await readPublicRows<{photo_order?:Record<string,string[]>}>(
    "homepage_theme", new URLSearchParams({select:"photo_order"})) : [];
  const savedOrder=snapshot?.photo_order?.[first?.slug];
  const initialOrder=Array.isArray(savedOrder) && savedOrder.every(key=>/^recap-[0-9]+$/.test(key))
    ? savedOrder : undefined;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(SITE_JSON_LD) }} />
      {first && <script dangerouslySetInnerHTML={{__html:`try{
       const saved=JSON.parse(localStorage.getItem("mt-browsing-city")||"null")||JSON.parse(localStorage.getItem("mt-city")||"null");
       if(saved && saved!==${jsonLd(first.slug)}){
         const style=document.createElement("style");
         style.textContent=".cs-first-visit{visibility:hidden}";
         document.head.appendChild(style);
       }
    }catch{}`}}/>}
      <SwapHero initialCity={first} initialOrder={initialOrder} />
      <Suspense fallback={null}><WeekendScrollCard /></Suspense>
      <div className="landing-below">
        <Suspense fallback={null}><LandingDiscovery /></Suspense>
        <Suspense fallback={null}><HomepageTrendingGames /></Suspense>
        <Suspense fallback={null}><CommunityDiscovery /></Suspense>
        <Suspense fallback={null}><FamiliarFaces /></Suspense>
        <Suspense fallback={null}><LaptopCategories /></Suspense>
        <Suspense fallback={null}><PriceRows /></Suspense>
        <Suspense fallback={null}><TripBanner /></Suspense>
        <Suspense fallback={null}><Overheard /></Suspense>

        <section className="wrap sec" id="how" style={{ scrollMarginTop: "8rem" }}>
          <h2 className="h2 how-h">Solo to <span className="serif">squad</span> in 3 steps.</h2>
          <HowItWorks items={STEPS} />
          <p><Link href="/guides/">First meetup, booking and local event guides →</Link></p>
        </section>

        <section className="wrap">
          <Reveal className="band hosts-band">
            <div className="sec-head">
              <div><span className="eyebrow">The people behind every plan</span><h2 className="h2">Meet your <span className="serif">hosts.</span></h2><p>Real people, verified by our team, who love bringing strangers together.</p></div>
              <NotHost><Link className="btn btn-sun" href="/host/">Become a host</Link></NotHost>
            </div>
            <Hosts />
          </Reveal>
        </section>

        <Suspense fallback={null}><PastExperiences /></Suspense>
        <section className="wrap laptop-final" aria-labelledby="laptop-final-heading">
          <h2 id="laptop-final-heading">Your next connection starts here.</h2>
          <Link className="btn btn-sun" href="/events/">Explore meetups →</Link>
        </section>
      </div>
      <Suspense fallback={null}><GiftSurprise /></Suspense>
    </>
  );
}
