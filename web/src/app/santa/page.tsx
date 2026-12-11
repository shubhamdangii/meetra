import { sectionMetadata } from "@/lib/content-seo.server";
import type { Metadata } from "next";
import { Suspense } from "react";
import SantaOnline from "@/components/SantaOnline";

export const metadata: Metadata = { ...sectionMetadata("santa"), robots: { index: false } };

export default function Page() {
  return <Suspense><SantaOnline /></Suspense>;
}
