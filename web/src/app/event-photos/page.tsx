import type { Metadata } from "next";
import { Suspense } from "react";
import EventPhotosPage from "@/components/pages/EventPhotosPage";
export const metadata: Metadata = { title: "Private event photos", robots: { index: false, follow: false } };
export default function Page() { return <Suspense fallback={<p className="wrap">Loading event photos…</p>}><EventPhotosPage /></Suspense>; }
