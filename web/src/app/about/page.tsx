import { BUSINESS } from "@/lib/business";
import Link from "next/link";
import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { AnalyticsPreferences } from "@/components/GoogleAnalytics";
import styles from "./about.module.css";

export const metadata: Metadata = sectionMetadata("about");

const Acc = ({ q, children, open = false }: { q: string; children: React.ReactNode; open?: boolean }) => (
  <details className={styles.answer} open={open}><summary>{q}</summary><div>{children}</div></details>
);

const steps = [
  ["Find a plan", "Browse meetups in your city, from games and chai to sports and workshops."],
  ["Request a seat", "Log in and request a place. Track the request in Your plans."],
  ["Get confirmed", "For paid meetups, follow the payment instructions after approval. Check Your plans for your confirmation."],
  ["Show up", "Open Your plans for the meeting details and your entry pass."],
];

export default function Page() {
  return (
    <div className={`wrap ${styles.page}`} data-ui-polish="about">
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>About Minglos</p>
          <h1 id="about-title">Come solo.<br />Meet new people.</h1>
          <p>Minglos helps you find and book small-group meetups in your city. Pick something you enjoy, from board games over chai to a weekend on the court.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/events/">Find a meetup</Link>
            <Link className={styles.secondary} href="#how-it-works">How it works</Link>
          </div>
        </div>
        <figure className={styles.photo}>
          {/* The photo is already served in the Boards & Chai event gallery. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/events/Boards%20%26%20Chai/IMG_1902.jpg`} alt="People raising glasses of chai around a table" width={736} height={599} fetchPriority="high" />
          <figcaption>Boards &amp; Chai</figcaption>
        </figure>
      </section>

      <section className={styles.flow} id="how-it-works" aria-labelledby="booking-title">
        <div className={styles.flowHead}>
          <h2 id="booking-title">From finding a plan to showing up</h2>
          <Link href="/guides/first-solo-meetup/">Read the first meetup guide <span aria-hidden="true">→</span></Link>
        </div>
        <ol className={styles.steps}>
          {steps.map(([title, description], index) => (
            <li key={title}><span aria-hidden="true">{index + 1}</span><h3>{title}</h3><p>{description}</p></li>
          ))}
        </ol>
      </section>

      <section className={styles.details} id="before">
        <h2>Before you go</h2>
        <div>
          <Acc q="How seat requests work" open>Request a seat for free. Track approval in Your plans. For paid meetups, approval holds your seat; our team shares the official QR via WhatsApp or email. Pay once. No transaction-number form is required; we confirm your seat and unlock the entry pass after verifying bank credit.</Acc>
          <Acc q="Priority by profile">When a plan is popular, the most complete profiles get seats and waiting-list places first. Nobody is blocked for a short profile.</Acc>
          <Acc q="Group size">Mostly 8 to 16 people, small enough that you actually talk to everyone.</Acc>
          <Acc q="Where you'll meet">Cafés, courts, studios and other suitable spaces. Check the event page for venue status and Your plans for confirmed arrival instructions.</Acc>
          <Acc q="House rules">Be kind, be on time, no pushy dating or selling. Breaking them means you won&apos;t be invited back.</Acc>
          <Acc q="What you'll pay">The event page shows the booking fee and what is included. Food and drinks may be extra.</Acc>
        </div>
      </section>

      <section className={styles.details} id="safety">
        <h2>Help &amp; safety</h2>
        <div>
          <Acc q="Verified hosts" open>Hosts apply, speak with our team, and get approval from a Minglos admin. Hosts with poor feedback are removed.</Acc>
          <Acc q="Meeting places">Venues are arranged for each meetup. Check whether a venue and a host have been confirmed before making travel plans.</Acc>
          <Acc q="Balanced groups & women-only plans">Check each event’s audience label. Women-only meetups are listed when available.</Acc>
          <Acc q="Your number stays private">Only the hosts of plans you request (and our team) see it. No guest lists are shared.</Acc>
          <Acc q="Report anything">Use <Link href="/safety/#contact">Help &amp; safety</Link> to contact the team during or after a plan. We review reports and can restrict access when necessary.</Acc>
        </div>
      </section>

      <section className={styles.details} id="terms">
        <h2>Terms &amp; privacy</h2>
        <div id="privacy">
          <p>Minglos is operated by {BUSINESS.legalName} as a proprietorship.</p>
          <p>Minglos and its team organise and host their own events. Independent hosts may also organise events listed on Minglos. Where Minglos collects a booking payment on behalf of an independent host, Minglos settles with that host later.</p>
          <nav className={styles.resources} aria-label="Booking policies and support">
            <Link href="/terms/">Terms</Link>
            <Link href="/privacy/">Privacy policy</Link>
            <Link href="/refunds/">Cancellation and refunds</Link>
            <Link href="/delivery/">Event pass delivery</Link>
            <Link href="/contact/">Contact Minglos</Link>
          </nav>
          <Acc q="Payments & refunds">Paid reservations are payable after approval and are non-refundable once paid, subject to applicable law and specific event policies. If an event is cancelled by the organiser, Minglos initiates a full refund within 3–5 working days of cancellation. Bank credit may take longer. Read the <Link href="/refunds/">full cancellation and refund policy</Link>.</Acc>
          <Acc q="What we store">Your profile and requests are stored securely, protected by industry-standard encryption and strict access controls. Private details are visible only to you, the hosts of plans you request, and our team. Saved plans and swipes are also kept in your own browser.</Acc>
          <Acc q="Website analytics">We measure coarse referral sources and cities to understand how people discover Minglos. Visits are aggregated; for new accounts and seat requests we privately associate the source and city with the existing account or request to avoid double counting. Only main admins see aggregated reports. We do not store raw referral URLs or search terms for this measurement. Browser Do Not Track and Global Privacy Control are respected.</Acc>
          <Acc q="Optional Google Analytics">If you allow analytics, Google Analytics receives coarse page categories, referral source, browsing city and activity events. We do not send names, contact details, booking or game room codes, or raw URLs. Ads personalization is disabled. You can change your choice at any time. <AnalyticsPreferences /></Acc>
          <Acc q="Age (18+ only)">You must be 18 or older to create an account, request a seat or host. Your date of birth is checked when you add it, and we may ask for ID at the door.</Acc>
          <Acc q="Third-party content licenses">Some city photographs are used under Creative Commons licenses. <a href={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/cities/credits.html"}>Source and license information</a>.</Acc>
        </div>
      </section>
    </div>
  );
}

