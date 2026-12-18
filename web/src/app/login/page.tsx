import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import LoginPage from "@/components/pages/LoginPage";

export const metadata: Metadata = { ...pageMeta({ title: "Log in", description: "Sign in to explore and book Minglos meetups.", path: "/login/", image: brandPreviewPath("login") }), robots: { index: false, follow: false } };

export default function Page() { return <Suspense><LoginPage /></Suspense>; }
