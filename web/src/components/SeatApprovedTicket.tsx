"use client";

import { useEffect, useState } from "react";
import { store } from "@/lib/store";
import styles from "./PlanReactionCard.module.css";
import tone from "./PopupTone.module.css";

export default function SeatApprovedTicket({ requestId, eventId }: { requestId: number; eventId: string }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const key = "mt-seen-approval-tickets";
    const ticket = requestId + ":" + eventId;
    const seen = store.get<string[]>(key, []);
    if (seen.includes(ticket)) return;
    setShown(true);
    store.set(key, [...seen.slice(-199), ticket]);
  }, [requestId, eventId]);

  if (!shown) return null;
  return (
    <section className={`${styles.approval} ${tone.green} ${tone.surface}`} aria-label="Seat approved">
      <span className={styles.stamp}>Seat approved</span>
      <p>Chalo, baat pakki ho gayi. Seat ki… baaki kya pata. 👀</p>
      <small>Your QR pass is right below.</small>
    </section>
  );
}
