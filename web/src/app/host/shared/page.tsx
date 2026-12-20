import "@/app/route-styles/workspaces.css";
import type { Metadata } from "next";
import { CoHostWorkspace } from "@/components/host/EventCoHosts";
import "@/components/host/host-studio.css";

export const metadata: Metadata = { title: "Co-host workspace", robots: { index: false } };

export default function Page() {
  return <div className="wrap"><CoHostWorkspace /></div>;
}
