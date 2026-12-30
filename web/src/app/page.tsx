import { Suspense } from "react";
import type { Metadata } from "next";
import { HOME_DESCRIPTION, HOME_H1, SITE_JSON_LD, jsonLd, pageMeta } from "@/lib/seo";
import GiftSurprise from "@/components/GiftSurprise";
import WeekendScrollCard from "@/components/WeekendScrollCard";
import { LandingDiscovery } from "@/components/Home";
import { SideStories } from "@/components/HomeSections";
import "./landing-desktop.css";
import "./home-feed.css";

export const metadata: Metadata = pageMeta({ description: HOME_DESCRIPTION, path: "/" });

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(SITE_JSON_LD) }} />
      <SideStories />
      <Suspense fallback={null}><WeekendScrollCard /></Suspense>
      <div className="landing-below plan-stage">
        <div className="plan-sheet">
          <h1 className="sr">{HOME_H1}</h1>
          <Suspense fallback={<div aria-hidden="true" style={{ minHeight: 480 }} />}><LandingDiscovery /></Suspense>
          <Suspense fallback={null}><GiftSurprise /></Suspense>
        </div>
      </div>
    </>
  );
}
