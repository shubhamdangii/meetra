import Link from "next/link";
import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import styles from "./About.module.css";
import { AnalyticsPreferences } from "@/components/GoogleAnalytics";

export const metadata: Metadata = sectionMetadata("about");

const Acc = ({ q, children, open = false }: { q: string; children: React.ReactNode; open?: boolean }) => (
  <details className={styles.faq} open={open}><summary>{q}</summary><div className={styles.answer}>{children}</div></details>
);

export default function Page() {
  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={styles.intro}>
          <span className={styles.kicker}>About Minglos</span>
          <h1 id="about-title">Come solo.<br/> <em>Leave with <span className={styles.keepTogether}>a squad.</span></em></h1>
          <p>Making friends as an adult is weirdly hard. So we made it easy: small groups, a plan worth showing up for, and a team that helps you find the right meetup.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/events/">Find meetups in your city</Link>
            <Link className={styles.secondary} href="/contact/">Talk to us</Link>
          </div>
        </div>
        <div className={styles.heroPhoto}>
          <img src={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/recaps/shaam-mastani-past/2.webp"} alt="A previous Minglos evening meetup under string lights" width={1100} height={619} />
          <span>From a Minglos meetup</span>
        </div>
      </section>

      <section className={styles.highlights} aria-label="What to expect">
        <div className={styles.highlight}><span className={styles.stat}>₹0</span><h2>To request a seat</h2><p>Pay for a paid meetup only after approval.</p><a href="#before">How booking works ↓</a></div>
        <div className={styles.highlight}><span className={styles.stat}>8–16</span><h2>People, usually</h2><p>Small groups so you can actually get to know everyone.</p><a href="#before">Before you go ↓</a></div>
        <div className={styles.highlight}><span className={styles.stat}>18+</span><h2>Meet with confidence</h2><p>Approved hosts, clear venue information and community rules.</p><a href="#safety">Help &amp; safety ↓</a></div>
      </section>

      <section className={styles.process} aria-labelledby="steps-title">
        <div className={styles.sectionHeading}><h2 id="steps-title">From solo to squad</h2><Link href="/guides/first-solo-meetup/">First meetup guide →</Link></div>
        <ol className={styles.steps}>
          {[
            ["Browse", "Browse dinners, games, sports, walks, workshops and weekend trips. Or swipe through them on Discover."],
            ["Request", "Log in and request a seat. When a plan is popular, the most complete profiles get seats first."],
            ["Get approved", "For paid meetups, payment is due after approval."],
            ["Show up", "Check Your plans for your confirmed meeting details and pass."]
          ].map(([title, text], i) => <li key={title}><span className={styles.stepNumber}>{i + 1}</span><div><h3>{title}</h3><p>{text}</p></div></li>)}
        </ol>
      </section>

      <section className={styles.why} aria-labelledby="why-title">
        <div><span className={styles.kicker}>Why Minglos</span><h2 id="why-title">Good plans. <em>Better together.</em></h2></div>
        <div><p>Minglos is a community event discovery and seat-booking platform. Browse event information before requesting a seat; for paid meetups, payment is due after approval.</p><p>Independent hosts organise events listed on Minglos. For paid events, Minglos collects the booking payment on behalf of the host and settles with the host later.</p></div>
      </section>

      <section className={styles.faqSection} id="before">
        <div className={styles.faqHeading}><span className={styles.kicker}>Before you go</span><h2>The <span className={styles.emphasis}>basics.</span></h2></div>
        <div>
          <Acc q="📝 How seat requests work" open>Request a seat for free. Track approval in Your plans. For paid meetups, approval holds your seat; our team shares the official QR via WhatsApp or email. Pay once. No transaction-number form is required; we confirm your seat and unlock the entry pass after verifying bank credit.</Acc>
          <Acc q="⭐ Priority by profile">When a plan is popular, the most complete profiles get seats and waiting-list places first. Nobody is blocked for a short profile.</Acc>
          <Acc q="👥 Group size">Mostly 8 to 16 people, small enough that you actually talk to everyone.</Acc>
          <Acc q="📍 Where you'll meet">Cafés, courts, studios and other suitable spaces. Check the event page for venue status and Your plans for confirmed arrival instructions.</Acc>
          <Acc q="📜 House rules, enforced">Be kind, be on time, no pushy dating or selling. Breaking them means you won&apos;t be invited back.</Acc>
          <Acc q="💸 What you'll pay">The event page shows the booking fee and what is included. Food and drinks may be extra.</Acc>
        </div>
      </section>

      <section className={styles.faqSection} id="safety">
        <div className={styles.faqHeading}><span className={styles.kicker}>Help &amp; safety</span><h2>Safe by <span className={styles.emphasis}>design.</span></h2></div>
        <div>
          <Acc q="Verified hosts" open>Hosts apply, speak with our team, and get approval from a Minglos admin. Hosts with poor feedback are removed.</Acc>
          <Acc q="Meeting places">Venues are arranged for each meetup. Check whether a venue and a host have been confirmed before making travel plans.</Acc>
          <Acc q="Balanced groups & women-only plans">Check each event’s audience label. Women-only meetups are listed when available.</Acc>
          <Acc q="Your number stays private">Only the hosts of plans you request (and our team) see it. No guest lists are shared.</Acc>
          <Acc q="Report anything">Use <Link href="/safety/#contact">Help &amp; safety</Link> to contact the team during or after a plan. We review reports and can restrict access when necessary.</Acc>
        </div>
      </section>

      <section className={styles.faqSection} id="terms">
        <div className={styles.faqHeading}><span className={styles.kicker}>The small print</span><h2>Terms &amp; <span className={styles.emphasis}>privacy.</span></h2></div>
        <div id="privacy">
          <p>Minglos is operated by AKASH.</p>
          <Acc q="Payments & refunds">Paid reservations are payable after approval and are non-refundable once paid. If an event is cancelled by the organiser, Minglos initiates a full refund within 3–5 working days of cancellation. Bank credit may take longer. Read the <Link href="/refunds/">full cancellation and refund policy</Link>.</Acc>
          <Acc q="What we store">Your profile and requests are stored securely, protected by industry-standard encryption and strict access controls. Private details are visible only to you, the hosts of plans you request, and our team. Saved plans and swipes are also kept in your own browser.</Acc>
          <Acc q="Website analytics">We measure coarse referral sources and cities to understand how people discover Minglos. Visits are aggregated; for new accounts and seat requests we privately associate the source and city with the existing account or request to avoid double counting. Only main admins see aggregated reports. We do not store raw referral URLs or search terms for this measurement. Browser Do Not Track and Global Privacy Control are respected.</Acc>
          <Acc q="Optional Google Analytics">If you allow analytics, Google Analytics receives coarse page categories, referral source, browsing city and activity events. We do not send names, contact details, booking or game room codes, or raw URLs. Ads personalization is disabled. You can change your choice at any time. <AnalyticsPreferences /></Acc>
          <Acc q="Age (18+ only)">You must be 18 or older to create an account, request a seat or host. Your date of birth is checked when you add it, and we may ask for ID at the door.</Acc>
          <Acc q="Third-party content licenses">Some city photographs are used under Creative Commons licenses. <a href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/cities/credits.html"}>Source and license information</a>.</Acc>
          <p className={styles.helpText}>For questions about payments or your information, contact the team through Help &amp; safety.</p>
        </div>
      </section>
      <section className={styles.support} aria-labelledby="help-title">
        <div><h2 id="help-title">Need a little help?</h2><p>Questions about a meetup, your booking, or Minglos?</p></div>
        <div className={styles.supportLinks}><Link href="/contact/">Contact Minglos →</Link><Link href="/safety/#contact">Help &amp; safety</Link><Link href="/delivery/">Event pass delivery</Link><Link href="/refunds/">Cancellation and refunds</Link><Link href="/terms/">Terms</Link><Link href="/privacy/">Privacy policy</Link></div>
      </section>
    </div>
  );
}

