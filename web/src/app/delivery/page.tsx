import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";

export const metadata: Metadata = pageMeta({ title: "Event passes and delivery", description: "Where to find your booking, entry pass and meeting details.", path: "/delivery/" });

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="legal">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Event passes and delivery</h1>
        <p>Where to find your booking, entry pass and meeting details.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7, overflowWrap: "anywhere"}}>
        <h2 style={{marginTop: "1.5rem"}}>Request a seat</h2>
        <p>Choose an <Link href="/events/">event</Link> and review its schedule, venue status, price in INR and inclusions. A request or waitlist entry does not guarantee admission. Check the status in <Link href="/saved/">Your plans</Link>.</p>
        <h2 style={{marginTop: "1.5rem"}}>Get your digital pass</h2>
        <p>For free meetups, check Your plans after approval. For paid meetups, approval holds the seat. Follow the official merchant QR instructions shared by the team via WhatsApp or email. There is no required transaction-number form. Your digital pass is delivered in <Link href="/saved/">Your plans</Link> once the booking is confirmed and any required payment is verified. The pass becomes available immediately after successful verification for a confirmed booking. Event passes are digital; no physical shipping is required.</p>
        <h2 style={{marginTop: "1.5rem"}}>Before you travel</h2>
        <p>Open the confirmed booking for arrival instructions. Show the pass at check-in. If payment was debited but your pass is missing, check your status and contact support before paying again.</p>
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
