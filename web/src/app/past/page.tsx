import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { Suspense } from "react";
import PastPage from "@/components/pages/PastPage";
import { MemoryGridSkeleton } from "@/components/ui";

export const metadata: Metadata = sectionMetadata("past");

export default function Page() { return <Suspense fallback={<div className="wrap route-loading"><h1>Past experiences.</h1><p role="status">Loading past events…</p><MemoryGridSkeleton count={6} /></div>}><PastPage /></Suspense>; }
