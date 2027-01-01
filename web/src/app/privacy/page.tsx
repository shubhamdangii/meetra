import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";
import { BUSINESS } from "@/lib/business";
import { AnalyticsPreferences } from "@/components/GoogleAnalytics";
export const metadata: Metadata = pageMeta({ title: "Privacy policy", description: "How Minglos handles account, booking and website analytics information.", path: "/privacy/" });

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="legal">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Privacy policy</h1>
        <p>How Minglos handles account, booking and website analytics information.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7, overflowWrap: "anywhere"}}>
        <p>Minglos is operated by {BUSINESS.legalName} as a proprietorship. See our <Link href="/contact/">registered business details and customer support</Link>.</p>
        <h2 style={{marginTop: "1.5rem"}}>Information we handle</h2>
        <p>Profile and booking-request information is stored using access controls. The platform also keeps saved plans and swipe preferences in your browser. Your private profile information is available to you, the hosts of plans you request and the Minglos team according to access rules. Public profile visibility is controlled by the platform’s profile settings.</p>
        <h2 style={{marginTop: "1.5rem"}}>Bookings and payment records</h2>
        <p>We use request status, party size, payment amount, payment status and refund status to manage bookings, issue passes and investigate payment problems. Online checkout providers process payment details under their own privacy policies.</p>
        <h2 style={{marginTop: "1.5rem"}}>Website analytics</h2>
        <p>We measure coarse referral sources and cities. Visits are aggregated; referral source and city may be associated privately with accounts and booking requests to avoid double counting. Raw referral URLs and search terms are not stored for this measurement. Browser Do Not Track and Global Privacy Control are respected.</p>
        <h2 style={{marginTop: "1.5rem"}}>Optional Google Analytics</h2>
        <p>With permission, Google Analytics receives coarse page categories, referral source, browsing city and activity events. Names, contact details, booking or game-room codes and raw URLs are not sent for this measurement. Ads personalization is disabled.</p>
        <AnalyticsPreferences />
        <h2 style={{marginTop: "1.5rem"}}>Your account and information</h2>
        <p>To ask a privacy question or request account deletion, email support from your registered email if you have one. If you use WhatsApp without a registered email, request deletion through the support phone listed on our <Link href="/contact/#account-deletion">contact page</Link>. We verify account ownership before processing deletion; never share your OTP or password.</p>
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
