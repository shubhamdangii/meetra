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
import { getPublicMeetupCities } from "@/lib/event-seo.server";

const STEPS = [
  ["01", "Pick a plan you'd actually enjoy", "Browse dinners, board games, sunrise treks and quiz nights in your city."],
  ["02", "Request a seat", "Sign in, request a seat and check Your plans for approval. The event page explains any payment required."],
  ["03", "Show up. We handle the awkward bit.", "Once confirmed, check Your plans for venue details and your pass. Check the event page to see whether a host has been assigned."],
];

export const metadata: Metadata = pageMeta({ description: HOME_DESCRIPTION, path: "/" });

export default async function HomePage() {
  const cities = await getPublicMeetupCities();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(SITE_JSON_LD) }} />
      <SwapHero />
      <WeekendScrollCard />
      <div className="landing-below">
        <LandingDiscovery />
        <HomepageTrendingGames />
        <CommunityDiscovery />
        <FamiliarFaces />
        <LaptopCategories />
        <PriceRows />
        <TripBanner />
        <Overheard />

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

        <PastExperiences />
        {cities.length > 0 && <section className="wrap sec seo-city-discovery" aria-labelledby="seo-city-heading">
          <h2 className="h2" id="seo-city-heading">Social meetups by city</h2>
          <p>Find upcoming events, weekend plans and experiences you can attend solo.</p>
          <div className="seo-city-links">{cities.map(city => <Link key={city.slug} className="btn btn-white" href={`/meetups/${city.slug}/`}>{city.name} · {city.events.length} upcoming</Link>)}</div>
        </section>}
        <section className="wrap laptop-final" aria-labelledby="laptop-final-heading">
          <h2 id="laptop-final-heading">Your next connection starts here.</h2>
          <Link className="btn btn-sun" href="/events/">Explore meetups →</Link>
        </section>
      </div>
      <GiftSurprise />
    </>
  );
}
