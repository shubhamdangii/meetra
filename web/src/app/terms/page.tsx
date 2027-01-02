import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";
import { BUSINESS } from "@/lib/business";
import BusinessIdentity from "@/components/BusinessIdentity";

export const metadata: Metadata = pageMeta({ title: "Terms of service", description: "Understand Minglos event reservations, participation and service delivery.", path: "/terms/" });

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="legal">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Terms of service</h1>
        <p>Understand Minglos event reservations, participation and service delivery.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7, overflowWrap: "anywhere"}}>
        <h2 style={{marginTop: "1.5rem"}}>About Minglos</h2>
        <p>Minglos is operated by {BUSINESS.legalName} as a proprietorship. Minglos and its team organise and host their own events. Independent hosts may also organise events listed on Minglos. Where Minglos collects a booking payment on behalf of an independent host, Minglos settles with that host later. It is a platform for discovering and booking community meetups, including group dinners, games, sports and other activities.</p>
        <BusinessIdentity />
        <h2 style={{marginTop: "1.5rem"}}>Booking and participation</h2>
        <p>You must be 18 or older to create an account, request a seat or host. Review the event description, date, venue status, price, inclusions and any additional costs before requesting a seat. A seat request is not a confirmed reservation. For paid events, request the seat for free and wait for approval. Pay only using official Minglos payment instructions (merchant QR shared via WhatsApp or email). We verify the received payment before issuing your confirmed pass. Free events do not require a booking fee.</p>
        <h2 style={{marginTop: "1.5rem"}}>Service delivery</h2>
        <p>Check <Link href="/saved/">Your plans</Link> for booking status, confirmed meeting details and any entry pass. Events with unconfirmed hosts or venues are identified on the event page. Check those details before arranging travel. See <Link href="/delivery/">digital pass and delivery details</Link> for check-in instructions.</p>
        <h2 style={{marginTop: "1.5rem"}}>Conduct</h2>
        <p>Respect other attendees and follow the <Link href="/safety/#rules">house rules</Link>. Report concerns through the support channel.</p>
        <h2 style={{marginTop: "1.5rem"}}>Payment, cancellation and refunds</h2>
        <p>Read the <Link href="/refunds/">cancellation and refund policy</Link> before paying. The <Link href="/events/">event listing</Link> and individual event page show the booking fee in INR and what is included; food and drinks may be extra.</p>
        <h2 style={{marginTop: "1.5rem"}}>Contact support</h2>
        <p>For questions, write to <a href={`mailto:${CONFIG.email}`}>{CONFIG.email}</a> or visit <Link href="/safety/#contact">Help &amp; safety</Link>.</p>
        <nav aria-label="Customer information" style={{display: "flex", flexWrap: "wrap", gap: "1rem", marginTop: "2rem"}}>
          <Link href="/about/">How Minglos works</Link>
          <Link href="/delivery/">Pass delivery</Link>
          <Link href="/contact/">Contact</Link>
          <Link href="/terms/">Terms</Link>
          <Link href="/privacy/">Privacy</Link>
          <Link href="/refunds/">Cancellation &amp; refunds</Link>
        </nav>
      </section>
    </div>
  );
}
