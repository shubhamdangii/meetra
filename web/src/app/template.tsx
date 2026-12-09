"use client";
// Re-mounts on every navigation → a soft fade/slide between pages.
// Not on the first page load: the static HTML must show its content even before (or without) JavaScript,
// otherwise Google and slow phones see an empty page if a script is late.
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

let navigated = false;   // false until the first page has mounted in the browser

export default function Template({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const [fade] = useState(() => navigated);
  useEffect(() => { navigated = true; }, []);
  return (
    <motion.div initial={reduce || !fade ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}
