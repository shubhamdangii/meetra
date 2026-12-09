"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { eventUrl, type MeetEvent } from "@/lib/events";
import { rupees } from "@/lib/razorpay";
import styles from "./PlanReactionCard.module.css";

export type PlanReaction =
  | { kind: "saved"; undo: () => void }
  | { kind: "cancelled"; nextPlan?: MeetEvent }
  | { kind: "checkout"; amount: number | null };

export function PlanReactionCard({ reaction, onClose }: { reaction: PlanReaction; onClose: () => void }) {
  if (reaction.kind === "saved") return <SavedReactionToast undo={reaction.undo} onClose={onClose} />;
  return <BlockingReactionCard reaction={reaction} onClose={onClose} />;
}

function SavedReactionToast({ undo, onClose }: { undo: () => void; onClose: () => void }) {
  return <aside className={styles.savedToast} aria-label="Saved event removed">
    <span role="status"><b>Plan removed from saved.</b><small>Weekend plans can change!</small></span>
    <button type="button" className={styles.undoToast} onClick={() => { undo(); onClose(); }}>Undo</button>
    <button type="button" className={styles.toastClose} aria-label="Close card" onClick={onClose}>×</button>
  </aside>;
}

function BlockingReactionCard({ reaction, onClose }: { reaction: Exclude<PlanReaction, { kind: "saved" }>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const detailId = useId();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node.showModal();
    closeButton.current?.focus();
    return () => {
      node.close();
      if (previous?.isConnected && previous !== document.body) previous.focus();
      else document.querySelector<HTMLElement>('.yp-tabs button[aria-pressed="true"]')?.focus();
    };
  }, []);

  const copy = reaction.kind === "cancelled"
      ? { label: "Booking cancelled", title: "Isliye toh abhi tak single ho 😏", detail: "Your booking is cancelled. You can find it under History in Your plans." }
      : { label: "Checkout closed", title: reaction.amount === null ? "Checkout close ho gaya." : "School-college pe itna paisa uda diya.",
          detail: "Check Your plans for payment status before retrying." };

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} aria-describedby={detailId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={styles.ticket}>
        <header className={styles.header}>
          <span className={styles.brand}>minglos</span>
          <button ref={closeButton} type="button" className={styles.close} aria-label="Close card" onClick={onClose}>×</button>
        </header>
        <div className={styles.body}>
          <span className={styles.stamp}>{copy.label}</span>
          <h2 id={titleId}>{copy.title}</h2>
          {reaction.kind === "checkout" && reaction.amount !== null && (
            <p className={styles.mainLine}>Hum toh bas {rupees(reaction.amount)} maang rahe the.</p>
          )}
          <p id={detailId} className={styles.detail}>{copy.detail}</p>
          {reaction.kind === "cancelled" && reaction.nextPlan && <p className={styles.detail}>Try <strong>{reaction.nextPlan.title}</strong> on {new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(reaction.nextPlan.date)}.</p>}
          <div className={styles.actions}>
            <>
              <button type="button" className={styles.primary} onClick={onClose}>Got it</button>
              {reaction.kind === "cancelled" && <Link className={styles.secondary} href={reaction.nextPlan ? eventUrl(reaction.nextPlan) : "/events/?booking=open"} onClick={onClose}>{reaction.nextPlan ? "See next plan" : "Find another plan"}</Link>}
              {reaction.kind === "checkout" && <Link className={styles.secondary} href="/saved/" onClick={onClose}>Your plans</Link>}
            </>
          </div>
          <div className={styles.barcode} aria-hidden="true" />
        </div>
      </div>
    </dialog>
  );
}
