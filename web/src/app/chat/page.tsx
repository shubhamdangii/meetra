import type { Metadata } from "next";
import { Suspense } from "react";
import ChatPage from "@/components/chat/ChatPage";
export const metadata: Metadata = { title: "Community chat", robots: { index: false } };
export default function Page() {
  return <Suspense fallback={<div className="wrap route-loading" role="status">Loading chat…</div>}><ChatPage /></Suspense>;
}
