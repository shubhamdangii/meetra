import "@/app/route-styles/host-profile.css";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import HostProfilePage from "@/components/pages/HostProfilePage";

export const metadata: Metadata = { ...pageMeta({ title: "Meet your host", description: "Meet a Minglos host and explore their public meetups.", path: "/host-profile/", image: brandPreviewPath("host-profile") }) };

export default function Page() {
  return <Suspense><HostProfilePage /></Suspense>;
}
