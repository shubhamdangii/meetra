import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { brandPreviewPath } from "@/lib/brand-share";
import { Suspense } from "react";
import { ProfileEntry } from "@/components/pages/WelcomeSetup";

export const metadata: Metadata = { ...pageMeta({ title: "Your profile", description: "Manage your Minglos account and profile securely.", path: "/profile/", image: brandPreviewPath("profile") }), robots: { index: false, follow: false } };

// /profile/ = full profile, /profile/?welcome=1 = short setup after the first login
export default function Page() { return <Suspense><ProfileEntry /></Suspense>; }
