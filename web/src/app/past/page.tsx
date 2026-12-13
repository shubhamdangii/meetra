import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { Suspense } from "react";
import PastPage from "@/components/pages/PastPage";

export const metadata: Metadata = sectionMetadata("past");

export default function Page() { return <Suspense fallback={<div className="wrap route-loading" role="status"><h1 className="visually-hidden">Past nights</h1>Loading past events…</div>}><PastPage /></Suspense>; }
