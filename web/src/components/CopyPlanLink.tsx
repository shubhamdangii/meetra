"use client";

import { useState } from "react";
import { copyShareText } from "@/lib/event-sharing";
import { CONFIG } from "@/lib/config";
import { usePublicEventPath } from "./PublicEventLinks";

export default function CopyPlanLink({ planRef }: { planRef: string }) {
  const [status, setStatus] = useState("");
  const url = CONFIG.siteUrl + usePublicEventPath(planRef);
  const [manual, setManual] = useState(false);
  return <>
    <button type="button" onClick={async () => {
      const copied = await copyShareText(url);
      setManual(!copied);
      setStatus(copied ? "Link copied. Ab group chat mein bhejo." : "Clipboard unavailable. Select and copy the link below.");
    }}>Copy event link</button>
    {status && <small role="status">{status}</small>}
    {manual && <input aria-label="Event link" readOnly value={url} onFocus={e => e.currentTarget.select()} />}
  </>;
}
