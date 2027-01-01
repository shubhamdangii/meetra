import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";

export const metadata: Metadata = pageMeta({ title: "Cancellation and refund policy", description: "Check what happens if you cancel, an event is called off or a payment fails.", path: "/refunds/" });

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="legal">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Cancellation and refund policy</h1>
        <p>Check what happens if you cancel, an event is called off or a payment fails.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7, overflowWrap: "anywhere"}}>
        <h2 style={{marginTop: "1.5rem"}}>Before you pay</h2>
        <p>Requesting a seat is free. Paid reservations become payable after approval. Review the event price, inclusions, date and venue status before paying.</p>
        <h2 style={{marginTop: "1.5rem"}}>Guest cancellation</h2>
        <p>To cancel, open <Link href="/saved/">Your plans</Link> and choose the cancellation option. Paid reservations are non-refundable once paid subject to applicable law, except where a specific event policy says otherwise.</p>
        <p><strong>Past event-specific policy: BollyTech, Bhilwara (26 December 2026 only).</strong> For a cancellation under that event policy, Minglos aims to return the full verified payment within 24 hours of cancellation. Bank processing times may vary. You may rejoin up to twice if registration is still open; a new booking requires a separate payment. Check Your Plans for each booking’s refund status.</p>
        <h2 style={{marginTop: "1.5rem"}}>If the organiser cancels</h2>
        <p>If Minglos or the host cancels the event, Minglos initiates a full refund within 3–5 working days of cancellation. This is when the refund is started. The date the money reaches your account depends on your bank or payment provider. Check <Link href="/saved/">Your plans</Link> for updates. If there is no update after five working days, email support with your event name and booking reference.</p>
        <h2 style={{marginTop: "1.5rem"}}>Payment problems</h2>
        <p>If your account was debited but your booking is not confirmed, check Your plans before retrying. For a missing confirmation or duplicate debit, contact support with your booking reference, amount and payment date. A transaction receipt or reference can help resolve an unmatched payment, but is not required in the normal booking flow. Manual UPI refunds are returned by the team and recorded only after the transfer is verified. Do not share your card details, bank password, UPI PIN or OTP. The event cancellation timeline above does not apply to failed debits. Ask support to check whether the payment was received and confirm the expected reversal or refund date. Bank processing times can vary.</p>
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
