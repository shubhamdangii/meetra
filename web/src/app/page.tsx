import type { Metadata } from "next";
import Link from "next/link";
import { HOME_DESCRIPTION, SITE_JSON_LD, jsonLd, pageMeta } from "@/lib/seo";
import FirstMeetupFaq from "@/components/FirstMeetupFaq";
import WeekendScrollCard from "@/components/WeekendScrollCard";
import PastExperiences from "@/components/PastExperiences";
import { Hosts, HowItWorks, Overheard, LandingDiscovery, LaptopCategories, PriceRows, SwapHero, TrendingSanta, TripBanner } from "@/components/Home";
import { Reveal } from "@/components/ui";
import "./landing-desktop.css";
import { NotHost } from "@/components/host/useIsHost";

const FAQ = [
  ["Will it be safe?", "Meetups are designed around public venues and hosted groups. Check the event page for the latest host and location details before attending. If anything feels wrong, use Help & safety to contact the team."],
  ["Will there be other women?", "Check the event’s audience label. Women-only meetups are listed when available."],
  ["Who sees my number?", "Your number is not shown to other guests. The event host and authorized team may use it to coordinate your booking."],
  ["What if I'm an introvert?", "Then you're our favourite kind of guest. Plans like the Introverts' Dinner are designed so you can listen first and talk when you feel like it."],
];
const STEPS = [
  ["01", "Pick a plan you'd actually enjoy", "Browse dinners, board games, sunrise treks and quiz nights in your city."],
  ["02", "Request a seat", "Sign in, request a seat and check Your plans for approval. The event page explains any payment required."],
  ["03", "Show up. We handle the awkward bit.", "Once confirmed, check Your plans for venue details and your pass. Check the event page to see whether a host has been assigned."],
];

export const metadata: Metadata = pageMeta({ description: HOME_DESCRIPTION, path: "/" });

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(SITE_JSON_LD) }} />
      <SwapHero />
      <WeekendScrollCard />
      <div className="landing-below">
        <LandingDiscovery />
        <TrendingSanta />
        <LaptopCategories />
        <PriceRows />
        <TripBanner />
        <Overheard />

        <section className="wrap sec" id="how" style={{ scrollMarginTop: "8rem" }}>
          <h2 className="h2 how-h">Solo to <span className="serif">squad</span> in 3 steps.</h2>
          <HowItWorks items={STEPS} />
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

        <section className="wrap sec home-faq" id="faq">
          <div className="faq-grid">
            <div className="faq-big">
              <span className="eyebrow">Questions we get asked most</span>
              <h2 style={{ marginTop: 10 }}>Coming alone? <span className="serif">Most people do.</span></h2>
              <p className="muted" style={{ marginTop: 18, maxWidth: 380 }}>Safety, payments, house rules and more: <Link href="/about/" style={{ textDecoration: "underline" }}>read how it all works</Link>.</p>
            </div>
            <div>{FAQ.map(([q, a], i) => <details key={q} className="acc" open={i === 0}><summary>{q}</summary><div className="acc-body">{a}</div></details>)}<FirstMeetupFaq /></div>
          </div>
        </section>

        <PastExperiences />
        <section className="wrap laptop-final" aria-labelledby="laptop-final-heading">
          <h2 id="laptop-final-heading">Your next connection starts here.</h2>
          <Link className="btn btn-sun" href="/events/">Explore meetups →</Link>
        </section>
      </div>
    </>
  );
}
