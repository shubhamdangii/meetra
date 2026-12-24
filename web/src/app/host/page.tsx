import "@/app/route-styles/workspaces.css";
import "@/app/route-styles/creator.css";
import "@/app/route-styles/host-profile.css";
import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/content-seo.server";
import { HostPage } from "@/components/pages/HostPage";

export const metadata: Metadata = sectionMetadata("creator");

export default function Page() {
  return <div className="wrap"><HostPage /></div>;
}
