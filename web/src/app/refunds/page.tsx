import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";

export const metadata: Metadata = pageMeta({ title: "Cancellation and refund policy", description: "Find the existing booking cancellation rules and how to get help with payment issues.", path: "/refunds/" });

export default function Page() {
  return (
    <div className="wrap">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Cancellation and refund policy</h1>
        <p>Find the existing booking cancellation rules and how to get help with payment issues.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7}}>
        <h2>Before you pay</h2>
        <p>Requesting a seat is free. Paid reservations become payable after approval. Review the event price, inclusions, date and venue status before paying.</p>
        <h2>Guest cancellation</h2>
        <p>To cancel, open <Link href="/saved/">Your plans</Link> and choose the cancellation option. Paid reservations are non-refundable once paid under the existing booking policy, subject to applicable law.</p>
        <h2>Event cancelled by Minglos</h2>
        <p>If Minglos cancels a plan, you receive a full refund. Contact support with the event name and booking reference if you need help with a cancellation or refund.</p>
        <h2>Payment problems</h2>
        <p>If your account was debited but your booking is not confirmed, contact support with the booking and transaction reference. Do not share your card details, bank password, UPI PIN or OTP. Support can look into the payment status and communicate the next steps and expected timing.</p>
        <h2>Contact support</h2>
        <p>For questions, write to <a href={`mailto:${CONFIG.email}`}>{CONFIG.email}</a> or visit <Link href="/safety/#contact">Help &amp; safety</Link>.</p>
        <nav aria-label="Customer information" style={{display: "flex", flexWrap: "wrap", gap: "1rem", marginTop: "2rem"}}>
          <Link href="/about/">How Minglos works</Link>
          <Link href="/terms/">Terms</Link>
          <Link href="/privacy/">Privacy</Link>
          <Link href="/refunds/">Cancellation &amp; refunds</Link>
        </nav>
      </section>
    </div>
  );
}
