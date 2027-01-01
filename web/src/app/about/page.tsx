import { BUSINESS } from "@/lib/business";
import Link from "next/link";
import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { Reveal } from "@/components/ui";
import { AnalyticsPreferences } from "@/components/GoogleAnalytics";

export const metadata: Metadata = sectionMetadata("about");

const Acc = ({ q, children, open = false }: { q: string; children: React.ReactNode; open?: boolean }) => (
  <details className="acc" open={open}><summary>{q}</summary><div className="acc-body">{children}</div></details>
);

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="about">
      <section className="page-hero">
        <span className="eyebrow">How it works</span>
        <h1>Making friends as an adult is <span className="serif">weirdly hard.</span></h1>
        <p>So we made it easy: small groups, a plan worth showing up for, and a team that helps you find the right meetup.</p>
      </section>

      <p><Link href="/events/">Find meetups in your city</Link> · <Link href="/guides/first-solo-meetup/">First meetup guide</Link></p>
      <p>Minglos is a community event discovery and seat-booking platform. Browse event information before requesting a seat; for paid meetups, payment is due after approval. Read our <Link href="/terms/">terms</Link>, <Link href="/privacy/">privacy policy</Link> and <Link href="/refunds/">cancellation and refund policy</Link>, or <Link href="/safety/#contact">contact support</Link>.</p>
      <p>Minglos and its team organise and host their own events. Independent hosts may also organise events listed on Minglos. Where Minglos collects a booking payment on behalf of an independent host, Minglos settles with that host later.</p>
      <p><Link href="/delivery/">Event pass delivery</Link> · <Link href="/refunds/">Cancellation and refunds</Link> · <Link href="/contact/">Contact Minglos</Link></p>
      <section className="steps sec" style={{ paddingTop: 20 }}>
        {[["01", "Browse", "Browse dinners, games, sports, walks, workshops and weekend trips. Or swipe through them on Discover."],
          ["02", "Request", "Log in and request a seat. When a plan is popular, the most complete profiles get seats first."],
          ["03", "Show up", "Check Your plans for your confirmed meeting details and pass."]].map(([n, t, d], i) => (
          <Reveal key={n} delay={i * 0.1} className="step"><span className="num">{n}</span><h3>{t}</h3><p>{d}</p></Reveal>
        ))}
      </section>

      <section className="faq-grid sec" id="before">
        <div className="faq-big"><span className="eyebrow">Before you go</span><h2 style={{ marginTop: 10 }}>The <span className="serif">basics.</span></h2></div>
        <div>
          <Acc q="📝 How seat requests work" open>Request a seat for free. Track approval in Your plans. For paid meetups, approval holds your seat; our team shares the official QR via WhatsApp or email. Pay once. No transaction-number form is required; we confirm your seat and unlock the entry pass after verifying bank credit.</Acc>
          <Acc q="⭐ Priority by profile">When a plan is popular, the most complete profiles get seats and waiting-list places first. Nobody is blocked for a short profile.</Acc>
          <Acc q="👥 Group size">Mostly 8 to 16 people, small enough that you actually talk to everyone.</Acc>
          <Acc q="📍 Where you'll meet">Cafés, courts, studios and other suitable spaces. Check the event page for venue status and Your plans for confirmed arrival instructions.</Acc>
          <Acc q="📜 House rules, enforced">Be kind, be on time, no pushy dating or selling. Breaking them means you won&apos;t be invited back.</Acc>
          <Acc q="💸 What you'll pay">The event page shows the booking fee and what is included. Food and drinks may be extra.</Acc>
        </div>
      </section>

      <section className="faq-grid sec" id="safety">
        <div className="faq-big"><span className="eyebrow">Help &amp; safety</span><h2 style={{ marginTop: 10 }}>Safe by <span className="serif">design.</span></h2></div>
        <div>
          <Acc q="Verified hosts" open>Hosts apply, speak with our team, and get approval from a Minglos admin. Hosts with poor feedback are removed.</Acc>
          <Acc q="Meeting places">Venues are arranged for each meetup. Check whether a venue and a host have been confirmed before making travel plans.</Acc>
          <Acc q="Balanced groups & women-only plans">Check each event’s audience label. Women-only meetups are listed when available.</Acc>
          <Acc q="Your number stays private">Only the hosts of plans you request (and our team) see it. No guest lists are shared.</Acc>
          <Acc q="Report anything">Use <Link href="/safety/#contact">Help &amp; safety</Link> to contact the team during or after a plan. We review reports and can restrict access when necessary.</Acc>
        </div>
      </section>

      <section className="faq-grid sec" id="terms">
        <div className="faq-big"><span className="eyebrow">The small print</span><h2 style={{ marginTop: 10 }}>Terms &amp; <span className="serif">privacy.</span></h2></div>
        <div id="privacy">
          <p>Minglos is operated by {BUSINESS.legalName} as a proprietorship.</p>
          <Acc q="Payments & refunds">Paid reservations are payable after approval and are non-refundable once paid, subject to applicable law and specific event policies. If an event is cancelled by the organiser, Minglos initiates a full refund within 3–5 working days of cancellation. Bank credit may take longer. Read the <Link href="/refunds/">full cancellation and refund policy</Link>.</Acc>
          <Acc q="What we store">Your profile and requests are stored securely, protected by industry-standard encryption and strict access controls. Private details are visible only to you, the hosts of plans you request, and our team. Saved plans and swipes are also kept in your own browser.</Acc>
          <Acc q="Website analytics">We measure coarse referral sources and cities to understand how people discover Minglos. Visits are aggregated; for new accounts and seat requests we privately associate the source and city with the existing account or request to avoid double counting. Only main admins see aggregated reports. We do not store raw referral URLs or search terms for this measurement. Browser Do Not Track and Global Privacy Control are respected.</Acc>
          <Acc q="Optional Google Analytics">If you allow analytics, Google Analytics receives coarse page categories, referral source, browsing city and activity events. We do not send names, contact details, booking or game room codes, or raw URLs. Ads personalization is disabled. You can change your choice at any time. <AnalyticsPreferences /></Acc>
          <Acc q="Age (18+ only)">You must be 18 or older to create an account, request a seat or host. Your date of birth is checked when you add it, and we may ask for ID at the door.</Acc>
          <Acc q="Third-party content licenses">Some city photographs are used under Creative Commons licenses. <a href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/cities/credits.html"}>Source and license information</a>.</Acc>
          <p className="fine">For questions about payments or your information, contact the team through Help &amp; safety.</p>
        </div>
      </section>
    </div>
  );
}

