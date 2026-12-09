"use client";

import { useState } from "react";
import { absUrl } from "@/lib/store";
import { eventUrl } from "@/lib/events";

export default function CopyPlanLink({ planRef }: { planRef: string }) {
  const [status, setStatus] = useState("");
  const url = eventUrl(planRef);
  return <>
    <button type="button" onClick={async () => {
      try {
        await navigator.clipboard.writeText(absUrl(url));
        setStatus("Link copied. Ab group chat mein bhejo.");
      } catch { setStatus("Clipboard unavailable. Open the event page to share its link."); }
    }}>Copy event link</button>
    {status && <small role="status">{status}</small>}
  </>;
}
