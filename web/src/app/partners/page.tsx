import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { PartnerForm } from "@/components/pages/FormsPages";
import { Reveal } from "@/components/ui";
import Link from "next/link";

export const metadata: Metadata = sectionMetadata("partners");

export default function Page() {
  return (
    <div className="wrap" data-ui-polish="partners">
      <section className="page-hero mg-partner-hero">
        <span className="eyebrow">For brands &amp; venues</span>
        <h1>Fill your space with <span className="serif">new regulars.</span></h1>
        <p>We bring small groups of curious people to cafés, studios, courts and rooftops, on the quiet nights you most want filled.</p>
      </section>
      <nav className="mg-partner-actions" aria-label="Partnership actions"><a className="btn btn-sun" href="#partner-enquiry">Send an enquiry</a><Link className="btn btn-white" href="/safety/#contact">Contact support</Link></nav>
      <section className="steps" style={{ marginBottom: 24 }}>
        {[["🏠", "Venues", "Host our weekly plans on your slow weekdays. Guests order from your menu; we bring 10–30 people a night."],
          ["✨", "Brands", "Sponsor a series (a run club, a tasting, a workshop) and meet your audience in person, not in a feed."],
          ["🏢", "Teams", "Private socials for new joiners and remote teams, run by our hosts from start to finish."]].map(([ic, t, d], i) => (
          <Reveal key={t} delay={i * 0.1} className="step"><span className="num">{ic}</span><h3>{t}</h3><p>{d}</p></Reveal>
        ))}
      </section>
      <section className="split" style={{ paddingBottom: 40 }}>
        <div>
          <h2 className="h2">Venues we&apos;d <span className="serif" style={{ color: "var(--violet)" }}>love</span> to work with</h2>
          <p className="muted" style={{ margin: "14px 0 20px", maxWidth: 440 }}>Cafés with a big table, board-game cafés, rooftops, sports courts, art studios, bookshops and homestays near the city.</p>
        </div>
        <PartnerForm />
      </section>
      <section style={{ paddingBottom: 32 }} aria-labelledby="media-resources"><h2 id="media-resources" className="h2">For local media &amp; community calendars</h2><p className="muted">Covering social experiences in your city? Use our official event pages for current dates and details, or contact the team for approved artwork and interview requests.</p><p><Link href="/events/">Published meetup calendar</Link> · <Link href="/past/">Past meetup stories</Link> · <Link href="/past/goransh-live/">Bhilwara photo diary</Link> · <Link href="/guides/host-a-meetup/">Hosting guide</Link> · <Link href="/safety/#contact">Media enquiries</Link></p></section>
    </div>
  );
}

