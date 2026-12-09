import type { Metadata } from "next";
import { Suspense } from "react";
import HostProfilePage from "@/components/pages/HostProfilePage";

export const metadata: Metadata = { title: "Host", description: "Meet a minglos host: their plans, ratings and reviews from guests who came solo." };

export default function Page() {
  return <Suspense><HostProfilePage /></Suspense>;
}
