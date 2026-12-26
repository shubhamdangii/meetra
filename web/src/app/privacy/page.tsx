import Link from "next/link";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { CONFIG } from "@/lib/config";
import { AnalyticsPreferences } from "@/components/GoogleAnalytics";
export const metadata: Metadata = pageMeta({ title: "Privacy policy", description: "How Minglos handles account, booking and website analytics information.", path: "/privacy/" });

export default function Page() {
  return (
    <div className="wrap">
      <section className="page-hero">
        <span className="eyebrow">Minglos · Customer information</span>
        <h1>Privacy policy</h1>
        <p>How Minglos handles account, booking and website analytics information.</p>
      </section>
      <section className="sec" style={{maxWidth: 760, margin: "0 auto", lineHeight: 1.7, overflowWrap: "anywhere"}}>
        <h2 style={{marginTop: "1.5rem"}}>Information we handle</h2>
        <p>Profile and booking-request information is stored using access controls. The platform also keeps saved plans and swipe preferences in your browser. Your private profile information is available to you, the hosts of plans you request and the Minglos team according to access rules. Public profile visibility is controlled by the platform’s profile settings.</p>
        <h2 style={{marginTop: "1.5rem"}} id="event-avatars">Event avatars and guest counts</h2>
        <p>“Who’s coming” shows up to 14 illustrative avatars using AI-generated portraits and decorative letters. They do not identify guests or use their photos or initials. A starter row appears even before the first booking. It represents about 30% of capacity and grows with confirmed bookings up to 40% of capacity, with one to 14 avatars. These illustrations do not add to confirmed attendance. The + number counts additional confirmed guests beyond the avatars shown.</p>
        <p>Each event uses its own confirmed seat count, including group bookings. For BollyTech, the total also includes separate offline bookings reported by the organizer.</p>
        <h2 style={{marginTop: "1.5rem"}}>Bookings and payment records</h2>
        <p>We use request status, party size, payment amount, payment status and refund status to manage bookings, issue passes and investigate payment problems. Online checkout providers process payment details under their own privacy policies.</p>
        <h2 style={{marginTop: "1.5rem"}}>Website analytics</h2>
        <p>We measure coarse referral sources and cities. Visits are aggregated; referral source and city may be associated privately with accounts and booking requests to avoid double counting. Raw referral URLs and search terms are not stored for this measurement. Browser Do Not Track and Global Privacy Control are respected.</p>
        <h2 style={{marginTop: "1.5rem"}}>Optional Google Analytics</h2>
        <p>With permission, Google Analytics receives coarse page categories, referral source, browsing city and activity events. Names, contact details, booking or game-room codes and raw URLs are not sent for this measurement. Ads personalization is disabled.</p>
        <AnalyticsPreferences />
        <h2 style={{marginTop: "1.5rem"}}>Communications and WhatsApp</h2>
        <p>We use your contact information to respond to support requests and communicate about your account and reservations. Automated WhatsApp notifications are not currently enabled. Before enabling them, we will ask for explicit permission for booking updates, with separate optional consent for promotions. You can decline or withdraw WhatsApp consent without losing access to email support or Your plans. We will not send unsolicited WhatsApp promotions.</p>
        <p>When a WhatsApp notification service is enabled, we will update this policy to identify its provider, the information shared and how to manage consent. To withdraw consent or ask about your contact information, email <a href={`mailto:${CONFIG.email}`}>{CONFIG.email}</a>.</p>
        <h2 style={{marginTop: "1.5rem"}}>Your account and information</h2>
        <p>To ask a privacy question or request deletion of your account, contact support from your registered email address.</p>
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
