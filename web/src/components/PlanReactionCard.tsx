"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { eventUrl, type MeetEvent } from "@/lib/events";
import { rupees } from "@/lib/razorpay";
import styles from "./PlanReactionCard.module.css";
import tone from "./PopupTone.module.css";

export type PlanReaction =
  | { kind: "nazar"; title: string; detail: string }
  | { kind: "saved"; undo: () => void }
  | { kind: "cancelled"; nextPlan?: MeetEvent }
  | { kind: "checkout"; amount: number | null }
  | { kind: "santa-left"; isHost: boolean }
  | { kind: "santa"; title: string; detail: string; onTapAgain?: () => void };

export function PlanReactionCard({ reaction, onClose }: { reaction: PlanReaction; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const isChristmas = reaction.kind === "santa";
  const focusTitle = isChristmas || reaction.kind === "nazar";
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const detailId = useId();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node.showModal();
    const focusTarget = focusTitle ? heading.current : closeButton.current;
    focusTarget?.focus({ preventScroll: true });
    return () => {
      node.close();
      if (previous?.isConnected && previous !== document.body) previous.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>('.yp-tabs button[aria-pressed="true"]')?.focus();
    };
  }, [focusTitle]);

  const copy = reaction.kind === "nazar"
    ? { label: "Nazar check", title: reaction.title, detail: reaction.detail }
    : reaction.kind === "saved"
    ? { label: "Khaali ticket", title: "Plan save karne aaye the, sab uda gaye?", detail: "Phir bologe, “Weekend pe kuch tha hi nahi.”" }
    : reaction.kind === "cancelled"
      ? { label: "Booking cancelled", title: "Isliye toh abhi tak single ho 😏", detail: "Your booking is cancelled. You can find it under History in Your plans." }
      : reaction.kind === "santa-left"
        ? { label: "Room left", title: "Single by choice. Whose choice? 💀", detail: reaction.isHost ? "You’ve left the draw, but you’re still the host. Manage the room from Your games." : "You’ve left the room. If names were drawn, your host will handle your assignment." }
      : reaction.kind === "santa"
        ? { label: "Santa’s surprise", title: reaction.title, detail: reaction.detail }
        : { label: "Checkout closed", title: reaction.amount === null ? "Checkout close ho gaya." : "School-college pe itna paisa uda diya.",
          detail: "Check Your plans for payment status before retrying." };

  return (
    <dialog ref={dialog} className={isChristmas ? `${styles.dialog} ${styles.christmasDialog}` : styles.dialog} aria-labelledby={titleId} aria-describedby={detailId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={styles.ticket}>
        <header className={styles.header}>
          <span className={styles.brand}>minglos</span>
          {isChristmas && <span className={styles.greeting}>Merry Christmas</span>}
          <button ref={closeButton} type="button" className={isChristmas ? `${styles.close} ${styles.christmasClose}` : styles.close} aria-label="Close card" onClick={onClose}>×</button>
        </header>
        <div className={`${styles.body} ${tone.surface} ${reaction.kind === "nazar" ? tone.green : tone.red}${isChristmas ? ` ${styles.christmas}` : ""}`}>
          <span className={styles.stamp}>{copy.label}</span>
          <h2 ref={heading} id={titleId} aria-live={isChristmas ? "polite" : undefined} tabIndex={focusTitle ? -1 : undefined}>{copy.title}</h2>
          {reaction.kind === "checkout" && reaction.amount !== null && (
            <p className={styles.mainLine}>Hum toh bas {rupees(reaction.amount)} maang rahe the.</p>
          )}
          <p id={detailId} className={styles.detail}>{copy.detail}</p>
          {reaction.kind === "cancelled" && reaction.nextPlan && <p className={styles.detail}>Try <strong>{reaction.nextPlan.title}</strong> on {new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(reaction.nextPlan.date)}.</p>}
          {!isChristmas && <div className={styles.actions}>
            {reaction.kind === "saved" ? <>
              <button type="button" className={styles.primary} onClick={() => { reaction.undo(); onClose(); }}>Undo</button>
              <Link className={styles.secondary} href="/events/" onClick={onClose}>Plan dhundo</Link>
            </> : <>
              <button type="button" className={styles.primary} onClick={onClose}>Got it</button>
              {reaction.kind === "nazar" && <Link className={styles.secondary} href="/events/" onClick={onClose}>Plan dhundo</Link>}
              {reaction.kind === "cancelled" && <Link className={styles.secondary} href={reaction.nextPlan ? eventUrl(reaction.nextPlan) : "/events/?booking=open"} onClick={onClose}>{reaction.nextPlan ? "See next plan" : "Find another plan"}</Link>}
              {reaction.kind === "checkout" && <Link className={styles.secondary} href="/saved/" onClick={onClose}>Your plans</Link>}
            </>}
          </div>}
          {reaction.kind === "santa" && reaction.onTapAgain && <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => {
              onClose();
              reaction.onTapAgain?.();
            }}>Tap Santa again</button>
          </div>}
          {isChristmas ? <div className={styles.stars} aria-hidden="true">✦ ❋ ✦</div> : <div className={styles.barcode} aria-hidden="true" />}
        </div>
      </div>
    </dialog>
  );
}
