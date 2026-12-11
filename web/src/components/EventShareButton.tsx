"use client";

import { usePublicEventPath } from "./PublicEventLinks";
import { CONFIG } from "@/lib/config";
import { useRef, useState } from "react";
import styles from "./EventShareButton.module.css";
import { eventShareContent, copyShareText, shareEventText, whatsappShareLink } from "@/lib/event-sharing";
import type { MeetEvent } from "@/lib/events";

export default function EventShareButton({ event }: { event: MeetEvent }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState<"text" | "link">("text");
  const publicPath = usePublicEventPath(event.id);
  const { url, text } = eventShareContent(event, CONFIG.siteUrl, publicPath);
  async function copy(value: string, kind: "text" | "link") {
    setManual(kind);
    setStatus(await copyShareText(value) ? (kind === "link" ? "Event link copied." : "Event details and link copied.") : "Clipboard unavailable. Select and copy the text below.");
  }
  async function share() {
    setManual("text");
    const outcome = await shareEventText(text);
    if (outcome === "copied") setStatus("Event details and link copied.");
    if (outcome === "manual") setStatus("Unable to share automatically. Select and copy the text below.");
    if (outcome === "shared") dialog.current?.close();
  }
  return <>
    <button type="button" className="btn btn-white btn-sm" aria-label="Share" aria-haspopup="dialog" onClick={() => { setManual("text"); setStatus(""); dialog.current?.showModal(); }}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3m-5 5 5-5 5 5M5 12v8h14v-8"/></svg>Share
    </button>
    <dialog ref={dialog} aria-label="Share event" className={styles.dialog} onClick={e => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h3 style={{ margin: 0 }}>Share this event</h3>
        <button type="button" className="btn btn-white btn-sm" aria-label="Close share dialog" onClick={() => dialog.current?.close()}>✕</button>
      </div>
      <p className="muted" style={{ margin: "8px 0" }}>Send the details with a direct link to this meetup.</p>
      <textarea aria-label="Share message" readOnly value={manual === "link" ? url : text} onFocus={e => e.currentTarget.select()} rows={8} style={{ width: "100%", boxSizing: "border-box", resize: "vertical", padding: 12, border: "1px solid #d9ddcf", borderRadius: 12, color: "inherit", background: "transparent", font: "inherit" }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        <a className="btn btn-sun btn-sm" href={whatsappShareLink(text)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <button type="button" className="btn btn-white btn-sm" onClick={share}>Share to apps</button>
        <button type="button" className="btn btn-white btn-sm" onClick={() => copy(text, "text")}>Copy details</button>
        <button type="button" className="btn btn-white btn-sm" onClick={() => copy(url, "link")}>Copy link</button>
      </div>
      <p role="status" className="muted" style={{ margin: "8px 0 0", minHeight: "1.25em" }}>{status}</p>
    </dialog>
  </>;
}
