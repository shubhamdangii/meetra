import type { Metadata } from "next";
import { HostPage } from "@/components/pages/HostPage";

export const metadata: Metadata = { title: "Become a host", description: "Apply to host on minglos: a short form, then a quick verification call with our team." };

export default function Page() {
  return <div className="wrap"><HostPage /></div>;
}
