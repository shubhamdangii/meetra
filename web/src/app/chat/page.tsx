import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import ChatPage from "@/components/chat/ChatPage";
export const metadata: Metadata = { ...pageMeta({ title: "Community chat", description: "Connect with the Minglos community.", path: "/chat/", image: brandPreviewPath("chat") }), robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense fallback={<div className="wrap route-loading" role="status">Loading chat…</div>}><ChatPage /></Suspense>;
}
