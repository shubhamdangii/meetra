"use client";
// Re-mounts on every navigation → a soft fade/slide between pages.
// Not on the first page load: the static HTML must show its content even before (or without) JavaScript,
// otherwise Google and slow phones see an empty page if a script is late.
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// Styling only: route-local CSS avoids changing the shared root tokens.
const routeGroups: Record<string, string> = {
  events: "core", event: "core", e: "core", ticket: "core", saved: "core",
  swipe: "core", login: "core", profile: "core", chat: "core",
  meetups: "discovery", hosts: "discovery", past: "discovery", "event-photos": "discovery",
  guides: "discovery", about: "discovery",
  games: "support", contact: "support", delivery: "support", safety: "support",
  privacy: "support", refunds: "support", terms: "support", partners: "support",
  game: "play", play: "play", santa: "play",
  admin: "workspace", host: "workspace", "host-profile": "workspace",
};

let navigated = false;   // false until the first page has mounted in the browser

export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const route = pathname?.split("/").filter(Boolean)[0] || "home";
  const group = route === "home" ? "home" : Object.hasOwn(routeGroups, route) ? routeGroups[route] : "error";
  const reduce = useReducedMotion();
  const [fade] = useState(() => navigated);
  useEffect(() => { navigated = true; }, []);
  return (
    <motion.div data-mg-route={route} data-mg-ui={group} initial={reduce || !fade ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}
