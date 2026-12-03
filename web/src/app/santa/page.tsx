import type { Metadata } from "next";
import { Suspense } from "react";
import SantaOnline from "@/components/SantaOnline";

export const metadata: Metadata = { title: "Secret Santa online", robots: { index: false } };

export default function Page() {
  return <Suspense><SantaOnline /></Suspense>;
}
