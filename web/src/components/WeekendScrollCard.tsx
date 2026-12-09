"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { eventSeriesKey, eventUrl, fmtWhen, startsAt } from "@/lib/events";
import { lockScroll } from "@/lib/scrollLock";
import { nextPlans } from "@/lib/next-plans";
import { useApp } from "./AppProvider";
import styles from "./WeekendScrollCard.module.css";
import tone from "./PopupTone.module.css";

const seenKey = "mt-weekend-scroll-card";
const popupSound = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/audio/sunday-slip.wav";

function playPopupSound() {
  const audio = new Audio(popupSound);
  audio.volume = 0.42;
  void audio.play().catch(() => {});
}

export default function WeekendScrollCard() {
  const { inCity, upcoming, ready, customLoaded } = useApp();
  const [open, setOpen] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const opened = useRef(false);
  const uniquePlans = new Set<string>();
  const plans = nextPlans(upcoming.filter(inCity)).filter(event => {
    const key = eventSeriesKey(event);
    if (uniquePlans.has(key)) return false;
    uniquePlans.add(key);
    return true;
  }).slice(0, 3);

  const hasPlans = plans.length > 0;
  useEffect(() => {
    if (!ready || !customLoaded || !hasPlans || opened.current) return;
    try { if (sessionStorage.getItem(seenKey)) return; } catch { /* session storage is optional */ }

    let timer: number | undefined;
    const markSeen = () => {
      window.clearTimeout(timer);
      opened.current = true;
      try { sessionStorage.setItem(seenKey, "1"); } catch { /* session storage is optional */ }
    };
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest("a");
      if (link instanceof HTMLAnchorElement && new URL(link.href).pathname.endsWith("/event/")) markSeen();
    };
    const canOpen = () => !document.hidden && window.scrollY >= window.innerHeight * .55 &&
      !document.querySelector("dialog[open], [aria-modal='true'], .install-banner") &&
      !document.activeElement?.matches("input, textarea, select, [contenteditable='true']");
    const schedule = () => {
      if (opened.current || timer !== undefined || !canOpen()) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        if (opened.current || !canOpen()) return;
        markSeen();
        setOpen(true);
        if (navigator.userActivation?.hasBeenActive) playPopupSound();
      }, 2200 + Math.random() * 2200);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("scroll", schedule, { passive: true });
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("scroll", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [ready, customLoaded, hasPlans]);

  useEffect(() => {
    const node = dialog.current;
    if (!open || !hasPlans || !node) return;
    const previous = document.activeElement;
    const unlock = lockScroll();
    node.showModal();
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      node.close();
      unlock();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, hasPlans]);

  useEffect(() => {
    if (showPlans) heading.current?.focus();
  }, [showPlans]);

  if (!open || !plans.length) return null;
  return (
    <dialog
      ref={dialog}
      className={`${styles.slip} ${tone.green} ${tone.surface}`}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); setOpen(false); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) setOpen(false);
      }}
    >
      <div className={styles.controls}>
        <button className={styles.iconButton} type="button" aria-label="Play Sunday popup sound" onClick={playPopupSound}>
          <svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/></svg>
        </button>
        <button ref={closeButton} className={styles.iconButton} type="button" aria-label="Dismiss plan suggestions" onClick={() => setOpen(false)}>×</button>
      </div>
      <p className={styles.kicker}>Sunday loading…</p>
      {showPlans ? <>
        <h2 id={titleId} ref={heading} tabIndex={-1}>Pick your next plan</h2>
        <ul className={styles.plans}>
          {plans.map(event => <li key={event.id}><Link href={eventUrl(event)} onClick={() => setOpen(false)}><span>{event.title}</span><small>{fmtWhen(startsAt(event))}</small></Link></li>)}
        </ul>
      </> : <>
        <h2 id={titleId}>Scroll hi karoge toh Sunday aa jayega.</h2>
        <button type="button" className={styles.action} onClick={() => setShowPlans(true)}>Show me {plans.length === 1 ? "a plan" : plans.length + " plans"} <span aria-hidden="true">↗</span></button>
      </>}
    </dialog>
  );
}
