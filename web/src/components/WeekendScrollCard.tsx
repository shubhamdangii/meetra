"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { eventSeriesKey, eventUrl, fmtWhen, startsAt } from "@/lib/events";
import { lockScroll } from "@/lib/scrollLock";
import { nextPlans } from "@/lib/next-plans";
import { landingWeekEvents } from "@/lib/landing-carousel";
import { useApp } from "./AppProvider";
import { usePublicContentPaths } from "./PublicEventLinks";
import styles from "./WeekendScrollCard.module.css";

const seenKey = "mt-weekend-scroll-card";
const lastSloganKey = "mt-weekend-scroll-slogan";
const slogans = [
  "Life’s scrolling by. Ready to step out?",
  "Plans fell through? We’ve got a few more.",
  "Come to a meetup. You might find your crowd!",
  "Trade a few reels for a real memory.",
  "The group chat agreed. When are we meeting?",
  "Plenty of screen time. How about some face time?",
  "Skip the algorithm. Find your people."
] as const;

function pickSlogan() {
  let last: string | null = null;
  try { last = localStorage.getItem(lastSloganKey); } catch { /* storage is optional */ }
  const choices = slogans.filter(slogan => slogan !== last);
  const selected = choices[Math.floor(Math.random() * choices.length)];
  try { localStorage.setItem(lastSloganKey, selected); } catch { /* storage is optional */ }
  return selected;
}
const popupSound = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/audio/sunday-slip.wav";

type PopupAudio = { context: AudioContext; buffer: Promise<AudioBuffer | null> };

function playPopupSound(player: PopupAudio | null, dialog: HTMLDialogElement) {
  const fallback = () => {
    if (!dialog.open || navigator.userActivation?.hasBeenActive === false) return;
    const audio = new Audio(popupSound);
    audio.volume = 0.42;
    void audio.play().catch(() => {});
  };
  if (player?.context.state !== "running") {
    fallback();
    return;
  }
  const { context, buffer } = player;
  void buffer.then(sound => {
    if (!dialog.open || context.state === "closed") return;
    if (!sound || context.state !== "running") {
      fallback();
      return;
    }
    const source = context.createBufferSource();
    const volume = context.createGain();
    source.buffer = sound;
    volume.gain.value = 0.42;
    source.connect(volume).connect(context.destination);
    source.start();
  });
}

export default function WeekendScrollCard() {
  const { events: publicPaths } = usePublicContentPaths();
  const { inCity, upcoming, ready, customLoaded, catalogError } = useApp();
  const [open, setOpen] = useState(false);
  const [slogan, setSlogan] = useState<string>(slogans[0]);
  const [showPlans, setShowPlans] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const opened = useRef(false);
  const audio = useRef<PopupAudio | null>(null);
  const playedSound = useRef(false);

  useEffect(() => {
    try { if (sessionStorage.getItem(seenKey)) return; } catch { /* session storage is optional */ }
    const controller = new AbortController();
    const prepareAudio = () => {
      if (opened.current || typeof AudioContext === "undefined" ||
          navigator.userActivation?.hasBeenActive === false) return;
      if (!audio.current) {
        let context: AudioContext;
        try { context = new AudioContext(); } catch { return; }
        const buffer = fetch(popupSound, { signal: controller.signal })
          .then(response => {
            if (!response.ok) throw new Error("Popup audio could not load");
            return response.arrayBuffer();
          })
          .then(bytes => context.decodeAudioData(bytes))
          .catch(() => null);
        audio.current = { context, buffer };
      }
      if (audio.current.context.state === "suspended") {
        void audio.current.context.resume().catch(() => {});
      }
    };
    const gestures = ["pointerup", "touchend", "keydown"] as const;
    for (const gesture of gestures) {
      window.addEventListener(gesture, prepareAudio, { passive: true, signal: controller.signal });
    }
    return () => {
      controller.abort();
      void audio.current?.context.close().catch(() => {});
      audio.current = null;
    };
  }, []);
  const plans = useMemo(() => {
    if (!ready || !customLoaded || catalogError) return [];
    const uniquePlans = new Set<string>();
    const now=Date.now();
    return nextPlans(landingWeekEvents(upcoming.filter(inCity),now),now).filter(event => {
      const key = eventSeriesKey(event);
      if (uniquePlans.has(key)) return false;
      uniquePlans.add(key);
      return true;
    }).slice(0, 3);
  }, [upcoming, inCity, ready, customLoaded, catalogError, open]);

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
        setSlogan(pickSlogan());
        setOpen(true);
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
    if (!playedSound.current) {
      playedSound.current = true;
      playPopupSound(audio.current, node);
    }
    heading.current?.focus({ preventScroll: true });
    return () => {
      node.close();
      unlock();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, hasPlans]);

  useEffect(() => {
    if (showPlans) heading.current?.focus({ preventScroll: true });
  }, [showPlans]);

  if (!open || !plans.length) return null;
  return (
    <dialog
      ref={dialog}
      className={styles.slip}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); setOpen(false); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) setOpen(false);
      }}
    >
      <button className={styles.close} type="button" aria-label="Dismiss plan suggestions" onClick={() => setOpen(false)}>×</button>
      <p className={styles.kicker}>Reality check…</p>
      {showPlans ? <>
        <h2 id={titleId} ref={heading} tabIndex={-1}>Pick your next plan</h2>
        <ul className={styles.plans}>
          {plans.map(event => <li key={event.id}><Link href={publicPaths[event.id] ?? eventUrl(event)} onClick={() => setOpen(false)}><span>{event.title}</span><small>{fmtWhen(startsAt(event))}</small></Link></li>)}
        </ul>
      </> : <>
        <h2 id={titleId} ref={heading} className={styles.introTitle} tabIndex={-1}>{slogan}</h2>
        <button type="button" className={styles.action} onClick={() => setShowPlans(true)}>Show me {plans.length === 1 ? "a plan" : plans.length + " plans"} <span aria-hidden="true">↗</span></button>
      </>}
    </dialog>
  );
}
