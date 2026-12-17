"use client";

import { useEffect, useState } from "react";
import styles from "./PaidEventPrompt.module.css";
import tone from "./PopupTone.module.css";

type Props = { eventId: string; price: string; priceLabel: string; eligible: boolean };

export default function PaidEventPrompt({ eventId, price, priceLabel, eligible }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!eligible) return;
    const key = "mt-paid-event-prompt:" + eventId;
    try { if (sessionStorage.getItem(key)) return; } catch { /* storage may be blocked */ }
    const timer = window.setTimeout(() => {
      if (document.hidden || document.querySelector("dialog[open], [aria-modal='true']")) return;
      try { sessionStorage.setItem(key, "1"); } catch { /* keep the in-page state */ }
      setVisible(true);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [eligible, eventId]);

  if (!visible || !eligible) return null;
  return (
    <aside className={`${styles.prompt} ${tone.green} ${tone.surface}`} aria-labelledby="paid-event-prompt-title" onKeyDown={event => {
      if (event.key === "Escape") setVisible(false);
    }}>
      <button className={styles.close} type="button" onClick={() => setVisible(false)} aria-label="Dismiss booking suggestion">×</button>
      <p className={styles.price}>{price} <span>{priceLabel}</span></p>
      <h2 id="paid-event-prompt-title">You might just find your crowd here. 👀</h2>
      <p className={styles.copy}>Requesting a seat is free. Pay only after approval.</p>
      <div className={styles.actions}>
        <a className="btn btn-sun btn-sm" href="#book" onClick={() => {
          setVisible(false);
          document.getElementById("book")?.focus({ preventScroll: true });
        }}>See price &amp; request</a>
        <button className={styles.later} type="button" onClick={() => setVisible(false)}>Not now</button>
      </div>
    </aside>
  );
}
