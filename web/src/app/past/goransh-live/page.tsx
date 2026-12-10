import type { Metadata } from "next";
import { DiaryView } from "@/components/Diary";
import { GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Gouransh Is Live · Bhilwara",
  description: "The Minglos photo diary for Gouransh Is Live in Bhilwara.",
  path: "/past/goransh-live/",
});

export default function GouranshLiveDiary() {
  return <div className="wrap"><DiaryView planRef={GOURANSH_LIVE_PLAN_REF} /></div>;
}
