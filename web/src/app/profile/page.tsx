import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileEntry } from "@/components/pages/WelcomeSetup";

export const metadata: Metadata = { title: "Your profile", robots: { index: false } };

// /profile/ = full profile, /profile/?welcome=1 = short setup after the first login
export default function Page() { return <Suspense><ProfileEntry /></Suspense>; }
