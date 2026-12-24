import { localShots, type Shot } from "@/lib/cityPhotos";
import { valid, type Setting } from "@/lib/site-themes";
import { Suspense } from "react";

import {readPublicRows} from "@/lib/event-seo.server";
import type { Metadata } from "next";
import Link from "next/link";
import { HOME_DESCRIPTION, SITE_JSON_LD, jsonLd, pageMeta } from "@/lib/seo";
import { CommunityDiscovery } from "@/components/CommunityDiscovery";
import { FamiliarFaces } from "@/components/FamiliarFaces";
import GiftSurprise from "@/components/GiftSurprise";
import WeekendScrollCard from "@/components/WeekendScrollCard";
import PastExperiences from "@/components/PastExperiences";
import { Hosts, HowItWorks, LandingDiscovery, DesignDiscovery, LaptopCategories, PriceRows, SwapHero, TripBanner } from "@/components/Home";
import { DeferredHomepageReviews, DeferredHomepageTrending } from "@/components/DeferredHomepageSections";
import { HomepageTrendingPromo } from "@/components/HomepageTrendingPromo";
import { DEFAULT_TRENDING_GAME, trendingGame } from "@/lib/trending-games";
import { Reveal } from "@/components/ui";
import "./landing-desktop.css";
import { DesignIntro, DesignRequest, DesignFirstTime } from "@/components/DesignHomeParts";
const DESIGN = process.env.NEXT_PUBLIC_DESIGN_VARIANT === "true";
import { NotHost } from "@/components/host/useIsHost";

const STEPS = [
  ["01", "Pick a plan you'd actually enjoy", "Browse dinners, board games, sunrise treks and quiz nights in your city."],
  ["02", "Request a seat for free", "Wait for team approval. For paid events, receive official QR payment instructions on WhatsApp or email. Your pass unlocks after payment verification."],
  ["03", "Show up. We handle the awkward bit.", "Once confirmed, check Your plans for venue details and your pass. Check the event page to see whether a host has been assigned."],
];

export const metadata: Metadata = pageMeta({ description: HOME_DESCRIPTION, path: "/" });

export default async function HomePage() {
  // Render the first live city's public cover with the HTML on cold visits.
  // Never include account data or private albums in a static export.
  const cities = await readPublicRows<{slug:string;name:string}>("cities",
    new URLSearchParams({select:"slug,name",is_live:"eq.true",order:"name.asc"}));
  const first=cities[0];
  const [snapshot]=await readPublicRows<Setting>("homepage_theme",
    new URLSearchParams({select:"mode,month,revision,photo_order"}));
  const initialTheme=valid(snapshot)?snapshot:undefined;
  // Export the same public photo selection the interactive hero will request.
  // A failure in this optional snapshot must not stop the static site build.
  let initialPhotos: Shot[] | undefined;
  if (first) {
    try {
      const rows = await readPublicRows<Shot>("rpc/city_carousel_photos",
        new URLSearchParams({p_city:first.slug,p_editor:"false"}));
      const local = localShots(first.slug);
      const cached = new Map(local.map(shot => [shot.key,shot]));
      initialPhotos = [...rows.map(shot => ({...shot,src:cached.get(shot.key)?.src??shot.src})),...local.filter(shot => shot.key.startsWith("recap-"))];
    } catch { /* The first local photo stays available without a network request. */ }
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(SITE_JSON_LD) }} />
      {/* Keep the public first photo visible while a returning visitor's city resolves. */}
      {DESIGN ? <DesignIntro /> : <SwapHero initialCity={first} initialCities={cities.map(c=>c.slug)} initialPhotos={initialPhotos} initialTheme={initialTheme} initialTime={Date.now()} /> }
      {!DESIGN && <Suspense fallback={null}><WeekendScrollCard /></Suspense>}
      <div className={`landing-below${DESIGN ? " design-home-content" : ""}`}>
        <Suspense fallback={<div aria-hidden="true" style={{minHeight:480}} />}>{DESIGN ? <DesignDiscovery /> : <LandingDiscovery />}</Suspense>
        {DESIGN && <><DesignRequest /><DesignFirstTime /><Suspense fallback={null}><WeekendScrollCard /></Suspense></>}
        <Suspense fallback={null}><CommunityDiscovery /></Suspense>
        <Suspense fallback={null}><FamiliarFaces /></Suspense>
        <Suspense fallback={null}><LaptopCategories /></Suspense>
        <Suspense fallback={null}><PriceRows /></Suspense>
        <Suspense fallback={null}><TripBanner /></Suspense>
        <DeferredHomepageReviews />

        <section className="wrap sec" id="how" style={{ scrollMarginTop: "8rem" }}>
          <h2 className="h2 how-h">Solo to <span className="serif">squad</span> in 3 steps.</h2>
          <HowItWorks items={STEPS} />
          <p><Link href="/guides/">First meetup, booking and local event guides →</Link></p>
        </section>

        <Suspense fallback={null}><PastExperiences /></Suspense>
        <section className="wrap home-hosts-section">
          <Reveal className="band hosts-band">
            <div className="sec-head">
              <div><h2 className="h2">Meet your <span className="serif">hosts.</span></h2><p>Meet the verified people bringing your city together.</p></div>
              <Link className="btn btn-white" href="/hosts/">All hosts →</Link>
            </div>
            <Hosts />
            <NotHost><div className="home-host-join"><span>Love bringing people together?</span><Link href="/host/">Become a host →</Link></div></NotHost>
          </Reveal>
        </section>

        <DeferredHomepageTrending>
          <HomepageTrendingPromo game={trendingGame(DEFAULT_TRENDING_GAME)!} />
        </DeferredHomepageTrending>
        <section className="wrap laptop-final" aria-labelledby="laptop-final-heading">
          <h2 id="laptop-final-heading">Your next connection starts here.</h2>
          <Link className="btn btn-sun" href="/events/">Explore meetups →</Link>
        </section>
      </div>
      <Suspense fallback={null}><GiftSurprise /></Suspense>
    </>
  );
}

