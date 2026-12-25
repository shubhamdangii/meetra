"use client";

import { useEffect, useId, useState } from "react";
import "./community-illustration.css";

const INITIAL_SLOTS = new Set([1,4,7,11,14,18,21,24,28,31,34,38,41,44,48,51,54,58]);
const INITIALS = ["HE","L","M","N","O","A","R","S","P","K","D","V","T","J","B","G","I","U"];
const COLORS = ["blue","green","pink","gold","violet","teal"] as const;
const TOTAL = 60;
const PREVIEW = 10;

/** Editorial illustration only: independent of confirmed guests, registration counts, and availability. */
export function IllustrativeAvatarGrid({ portraits }: { portraits: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const gridId = useId();
  let initialIndex = 0;
  return <section className="community-illustration" aria-label="Community illustration, not event attendees">
    <h3>Community illustration</h3>
    <p className="community-caption"><strong>AI-generated fictional examples — not event attendees or registrations.</strong></p>
    <div className="community-avatar-grid" id={gridId} role="img" aria-label={`${expanded ? TOTAL : PREVIEW} of 60 fictional example avatars`}>
      {portraits.slice(0, expanded ? TOTAL : PREVIEW).map((photo, i) => {
        if (INITIAL_SLOTS.has(i)) {
          const k = initialIndex++;
          return <span key={i} aria-hidden="true" data-sample-initial="true" className={`community-avatar community-avatar--${COLORS[k % COLORS.length]}`}>{INITIALS[k]}</span>;
        }
        return <span className="community-avatar" key={i}><img src={photo} alt="" width={36} height={36} decoding="async" /></span>;
      })}
      {!expanded && <span className="community-avatar community-avatar-more" aria-hidden="true">+{TOTAL-PREVIEW}</span>}
    </div>
    <button type="button" className="community-avatar-toggle" aria-expanded={expanded} aria-controls={gridId} onClick={()=>setExpanded(v=>!v)}>
      {expanded ? "Show fewer illustrations" : "View all 60 fictional examples"}
    </button>
  </section>;
}

export function CommunityIllustration() {
  const [portraits, setPortraits] = useState<string[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/community-avatar-illustrations.json`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Illustrations unavailable");
        return response.json();
      }).then((data: unknown) => {
        if (!controller.signal.aborted && Array.isArray(data) && data.length===TOTAL &&
          data.every(item=>typeof item==="string" && item.startsWith("data:image/webp;base64,"))) setPortraits(data);
      }).catch(()=>{/* Optional editorial content must never block bookings. */});
    return () => controller.abort();
  }, []);
  return portraits ? <IllustrativeAvatarGrid portraits={portraits}/> : null;
}
