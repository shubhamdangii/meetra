import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";
import { BUSINESS } from "@/lib/business";
import BusinessIdentity from "@/components/BusinessIdentity";

export const metadata: Metadata = pageMeta({ title: "Contact Minglos", description: "Get help with a booking, a payment or your account.", path: "/contact/" });

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="legal">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Contact Minglos</h1>
        <p>Get help with a booking, a payment or your account.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7, overflowWrap: "anywhere"}}>
        <h2 style={{marginTop: "1.5rem"}}>Bookings and payments</h2>
        <p>Minglos is operated by {BUSINESS.legalName} as a proprietorship. Minglos and its team organise and host their own events. Independent hosts may also organise events listed on Minglos. Where Minglos collects a booking payment on behalf of an independent host, Minglos settles with that host later. For a booking question, include the event name, date and booking reference. For a payment issue, add the amount in INR and transaction reference. Never send a PIN, OTP, password or full card number.</p>
        <p><Link href="/saved/">Check your booking</Link> · <Link href="/refunds/">Review refund rules</Link></p>
        <h2 style={{marginTop: "1.5rem"}}>Privacy and safety</h2>
        <h3 id="account-deletion">Delete your account</h3>
        <p>Email support from your registered email, if you have one. If you signed up with WhatsApp and have no email on your account, call the support number below and request account deletion. Support will verify account ownership before processing your request. Never share your OTP or password.</p>
        <p>For a conduct concern, see <Link href="/safety/#report">how to report an incident</Link>.</p>
        <BusinessIdentity />
        <h2 style={{marginTop: "1.5rem"}}>Contact support</h2>
        <p>Call <a href="tel:+918398822403">+91 83988 22403</a>, email <a href={`mailto:${CONFIG.email}`}>{CONFIG.email}</a> or visit <Link href="/safety/#contact">Help &amp; safety</Link>.</p>
        <p>Customer support hours: 9 AM to 9 PM IST.</p>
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
