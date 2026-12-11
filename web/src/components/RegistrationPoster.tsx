"use client";

import { useMemo, useState } from "react";
import { canCreateRegistrationPoster, registrationPoster, POSTER_WIDTH, POSTER_HEIGHT, type PosterEvent } from "@/lib/event-poster";
import styles from "./RegistrationPoster.module.css";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const svgBlob = (svg: string) => new Blob([svg], { type: "image/svg+xml;charset=utf-8" });

/** Rendered only inside the authorised event management views, never on the public event. */
export default function RegistrationPoster({ event }: { event: PosterEvent }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const available = canCreateRegistrationPoster(event);
  const poster = useMemo(() => {
    if (!open || !available) return null;
    try { return registrationPoster(event); } catch { return null; }
  }, [open, available, event]);
  if (!available) return null;
  const png = async () => {
    if (!poster || busy || !canCreateRegistrationPoster(event)) return;
    setBusy(true); setStatus("");
    const url = URL.createObjectURL(svgBlob(poster.svg));
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = reject; image.src = url; });
      const canvas = document.createElement("canvas"); canvas.width = POSTER_WIDTH; canvas.height = POSTER_HEIGHT;
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(image, 0, 0, POSTER_WIDTH, POSTER_HEIGHT);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("PNG unavailable");
      download(blob, poster.filename + "-poster.png");
      setStatus("High-resolution poster ready.");
    } catch { setStatus("PNG export failed. Download the print-ready SVG instead."); }
    finally { URL.revokeObjectURL(url); setBusy(false); }
  };
  return <div className={styles.root}>
    <button type="button" className={styles.trigger} aria-expanded={open} onClick={() => {setOpen(v => !v); setStatus("");}}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M6 6h1M17 6h1M6 17h1"/></svg>
      {open ? "Hide registration poster" : "Generate registration QR & poster"}
    </button>
    {open && <section className={styles.panel} aria-label="Event registration poster">
      <div><h3>Get the word out.</h3><p>Print it, share it, or put it up at your venue. Scanning opens this event's public page to request a seat — not a check-in pass.</p></div>
      {poster ? <>
        {/* Locally generated SVG, no remote image or third-party QR service. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.preview} src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(poster.svg)} alt={"Registration poster for " + event.title} />
        <div className={styles.downloads}>
          <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={png}>{busy ? "Preparing…" : "Download HD PNG"}</button>
          <button type="button" className="btn btn-white btn-sm" onClick={() => {if (canCreateRegistrationPoster(event)) download(svgBlob(poster.svg), poster.filename + "-poster.svg");}}>Print-ready SVG</button>
          <button type="button" className="btn btn-white btn-sm" onClick={() => {if (canCreateRegistrationPoster(event)) download(svgBlob(poster.qrSvg), poster.filename + "-qr.svg");}}>QR only (SVG)</button>
        </div>
        <small>2480 × 3508 pixels · A4 proportions · SVG scales without losing quality.</small>
        <a href={poster.url} target="_blank" rel="noopener noreferrer">Test registration link ↗</a>
        <p role="status" className={styles.status}>{status}</p>
      </> : <p role="alert">Could not generate this poster. Close and try again.</p>}
    </section>}
  </div>;
}
