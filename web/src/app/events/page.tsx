import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { Suspense } from "react";
import EventsPage from "@/components/pages/EventsPage";

export const metadata: Metadata = sectionMetadata("explore");

export default function Page() {
  return <Suspense fallback={<div className="wrap route-loading" role="status"><h1 className="visually-hidden">Explore meetups</h1>Loading plans…</div>}><EventsPage /></Suspense>;
}
