import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { HostPage } from "@/components/pages/HostPage";

export const metadata: Metadata = pageMeta({ title: "Become an IRL creator", description: "Bring an idea to life with Minglos. Apply to host real-world experiences and bring people together in your city.", path: "/host/" });

export default function Page() {
  return <div className="wrap"><HostPage /></div>;
}
