import "@/app/route-styles/merch.css";
import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import MerchPage from "@/components/pages/MerchPage";

export const metadata: Metadata = sectionMetadata("merch");

export default function Page() {
  return <MerchPage />;
}
