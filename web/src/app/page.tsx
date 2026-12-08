import Link from "next/link";
import PastExperiences from "@/components/PastExperiences";
import { Deck, HostBandPhoto, Hosts, HowItWorks, Overheard, PlanSearch, PriceRows, SwapHero, TrendingSanta, TripBanner } from "@/components/Home";
import { Reveal } from "@/components/ui";
import { NotHost } from "@/components/host/useIsHost";

const FAQ = [
  ["Will it be safe?", "Every plan happens at a public, checked venue with a verified host there from start to finish. You can report anything, any time and we act the same day."],
  ["Will there be other women?", "Yes. We balance every group and many plans have more women than men. There are also women-only plans every week."],
  ["Who sees my number?", "Only your host, and only for that plan. It's never shown to other guests or shared with anyone."],
  ["What if I'm an introvert?", "Then you're our favourite kind of guest. Plans like the Introverts' Dinner are designed so you can listen first and talk when you feel like it."],
];
const STEPS = [
  ["01", "Pick a plan you'd actually enjoy", "Dinners, board games, sunrise treks, quiz nights: something every day of the week."],
  ["02", "Request a seat", "Log in with Google. The more complete your profile, the higher your priority."],
  ["03", "Show up. We handle the awkward bit.", "Your host starts with a game, introduces everyone and keeps the table talking."],
];

export default function HomePage() {
  return (
    <>
      <SwapHero />
      <PlanSearch />
      <TrendingSanta />
      <Deck />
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
          <div>{FAQ.map(([q, a], i) => <details key={q} className="acc" open={i === 0}><summary>{q}</summary><div className="acc-body">{a}</div></details>)}</div>
        </div>
      </section>

      <NotHost><section className="wrap sec home-host-section" style={{ paddingTop: 0 }}>
        <Reveal className="host-band">
          <div className="host-band-text">
            <span className="eyebrow">Host with minglos</span>
            <h2 className="h2">Got a table <span className="serif">in you?</span></h2>
            <p>Run a book club, a trek, a board-game night or anything you&apos;re great at. We bring the people, you bring the vibe.</p>
            <Link className="btn btn-ink" href="/host/">Join the host waiting list</Link>
          </div>
          <div className="host-band-pic"><HostBandPhoto /></div>
        </Reveal>
      </section></NotHost>

      <PastExperiences />
    </>
  );
}
