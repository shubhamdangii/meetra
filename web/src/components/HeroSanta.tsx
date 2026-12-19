"use client";

import { responsiveImage } from "@/lib/responsive-images";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import styles from "./HeroSanta.module.css";

const ornamentSrc = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/landing-santa.webp";
const hiddenUntilKey = "minglos-santa-hidden-until";
const breakDuration = 5 * 60 * 1000;
const fallDuration = 650;

const surprises = [
  { title: "You might meet someone special this Christmas. 👀", detail: "Santa’s hint? Start with a meetup." },
  { title: "A little Christmas adventure awaits. 🎄", detail: "You asked for a gift. Santa sent weekend plans." },
  { title: "Please don’t touch me. 🎅", detail: "This is my only coat, and dry cleaning is expensive." },
  { title: "Santa says, try coming solo. ✨", detail: "Who’ll sit next to you? That’s the surprise." },
  { title: "Something’s brewing this Christmas. ☕", detail: "Maybe it’s tea. Maybe it’s chemistry." },
];

export function HeroSanta() {
  const { showPlanReaction, toast } = useApp();
  const ornament = useRef<HTMLButtonElement>(null);
  const previousSurprise = useRef<number | null>(null);
  const taps = useRef(0);
  const tug = useRef<Animation | null>(null);
  const [hiddenUntil, setHiddenUntil] = useState<number | null>(null);
  const [falling, setFalling] = useState(false);
  const loading = hiddenUntil === null;
  const hidden = !!hiddenUntil && !falling;

  useEffect(() => {
    try {
      const until = Number(sessionStorage.getItem(hiddenUntilKey));
      setHiddenUntil(Number.isFinite(until) && until > Date.now() ? until : 0);
    } catch {
      setHiddenUntil(0);
    }
  }, []);

  useEffect(() => {
    if (!hiddenUntil) return;
    const timer = window.setTimeout(() => {
      setHiddenUntil(0);
    }, Math.max(0, hiddenUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [hiddenUntil]);

  useEffect(() => {
    if (!falling) return;
    const timer = window.setTimeout(() => setFalling(false), fallDuration);
    return () => window.clearTimeout(timer);
  }, [falling]);

  function tapSanta() {
    if (loading || hiddenUntil) return;
    taps.current += 1;
    tug.current?.cancel();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (taps.current < 3) {
      if (!document.activeElement?.closest("dialog")) ornament.current?.focus({ preventScroll: true });
      if (!reduced) {
        tug.current = ornament.current?.animate?.(
          [{ translate: "0 0" }, { translate: "0 8px", offset: .45 }, { translate: "0 0" }],
          { duration: 280, easing: "ease-out" },
        ) ?? null;
      }
      if (taps.current === 1) {
        const previous = previousSurprise.current;
        const choice = Math.floor(Math.random() * (previous === null ? surprises.length : surprises.length - 1));
        const index = previous !== null && choice >= previous ? choice + 1 : choice;
        previousSurprise.current = index;
        showPlanReaction({ kind: "santa", ...surprises[index], onTapAgain: tapSanta });
      } else {
        showPlanReaction({
          kind: "santa",
          title: "One more tap and I’ll fall! 🎅",
          detail: "The rope’s already loose. Don’t say Santa didn’t warn you.",
          onTapAgain: tapSanta,
        });
      }
      return;
    }

    taps.current = 0;
    toast("I’m off for a break. See you in five minutes! 🎅");
    requestAnimationFrame(() => {
      ornament.current?.closest(".swap-hero")?.querySelector<HTMLElement>(".hero-ctas a")?.focus({ preventScroll: true });
    });
    const until = Date.now() + (reduced ? 0 : fallDuration) + breakDuration;
    setFalling(!reduced);
    setHiddenUntil(until);
    try {
      sessionStorage.setItem(hiddenUntilKey, String(until));
    } catch {
      // The in-memory timer still brings Santa back.
    }
  }

  return (
    <span className={styles.hanger} data-santa-state={loading ? "loading" : falling ? "falling" : hidden ? "hidden" : "hanging"}>
      <button ref={ornament} type="button" className={styles.ornament}
        aria-label="Open Santa’s Christmas card" aria-haspopup="dialog"
        disabled={loading || falling || hidden} aria-hidden={loading || hidden || undefined} onClick={tapSanta}>
        <img src={ornamentSrc} {...responsiveImage(ornamentSrc, "(max-width:720px) clamp(56px, 17vw, 74px), 88px")} alt="" width={137} height={240} loading="lazy" decoding="async" />
      </button>
      <span className="sr" role="status">{hidden ? "Santa is taking a five-minute break." : ""}</span>
    </span>
  );
}
