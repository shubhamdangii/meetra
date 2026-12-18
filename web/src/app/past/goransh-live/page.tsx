import type { Metadata } from "next";
import Link from "next/link";
import { CONFIG } from "@/lib/config";
import { breadcrumbs, jsonLd, webPage } from "@/lib/seo";
import { PUBLIC_PAGES } from "@/lib/public-pages";
import { DiaryView } from "@/components/Diary";
import { GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { sectionMetadata } from "@/lib/content-seo.server";

export const metadata: Metadata = sectionMetadata("gouransh-live");

export default function GouranshLiveDiary() {
  const page = PUBLIC_PAGES["gouransh-live"];
  const photo = CONFIG.siteUrl + page.source;
  return <div className="wrap">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([{ name: "Past experiences", path: "/past/" }, { name: "Gouransh Is Live", path: page.path }])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...webPage({ name: page.title, description: page.description, path: page.path }), primaryImageOfPage: { "@type": "ImageObject", contentUrl: photo, caption: "Gouransh Is Live — Minglos photo diary in Bhilwara" } }) }} />
    <DiaryView planRef={GOURANSH_LIVE_PLAN_REF} initialSummary={<section className="page-hero"><h1>Gouransh Is Live</h1><p>Photos and memories from this Minglos meetup in Bhilwara.</p><img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${page.source}`} alt="Gouransh Is Live — photo from the Minglos meetup in Bhilwara" loading="lazy" decoding="async" style={{width:"100%",maxWidth:540,aspectRatio:"4 / 3",objectFit:"contain",borderRadius:16}} /></section>} />
    <p><Link href="/meetups/bhilwara/">Find upcoming Bhilwara meetups</Link> · <Link href="/past/">All photo diaries</Link></p>
  </div>;
}
