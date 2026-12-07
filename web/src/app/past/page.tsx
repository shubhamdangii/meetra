import type { Metadata } from "next";
import { Suspense } from "react";
import PastPage from "@/components/pages/PastPage";

export const metadata: Metadata = { title: "Past nights", description: "A look inside past minglos nights." };

export default function Page() { return <Suspense fallback={<div className="wrap route-loading" role="status">Loading past events…</div>}><PastPage /></Suspense>; }
