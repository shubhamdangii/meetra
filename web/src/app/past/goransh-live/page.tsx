import type { Metadata } from "next";
import { DiaryView } from "@/components/Diary";
import { GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { sectionMetadata } from "@/lib/content-seo.server";

export const metadata: Metadata = sectionMetadata("gouransh-live");

export default function GouranshLiveDiary() {
  return <div className="wrap"><DiaryView planRef={GOURANSH_LIVE_PLAN_REF} initialSummary={<section className="page-hero"><h1>Gouransh Is Live</h1><p>Photos and memories from this Minglos meetup in Bhilwara.</p></section>} /></div>;
}
