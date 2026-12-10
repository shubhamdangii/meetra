"use client";

import Image from "next/image";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import styles from "./HeroSanta.module.css";

const ornamentSrc = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/landing-santa.webp";
const hiddenUntilKey = "minglos-santa-hidden-until";
const breakDuration = 5 * 60 * 1000;
const fallDuration = 650;

export function HeroSanta() {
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

  function tapSanta(event: MouseEvent<HTMLButtonElement>) {
    if (loading || hiddenUntil) return;
    taps.current += 1;
    tug.current?.cancel();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (taps.current < 3) {
      if (!reduced) {
        tug.current = event.currentTarget.animate?.(
          [{ translate: "0 0" }, { translate: "0 8px", offset: .45 }, { translate: "0 0" }],
          { duration: 280, easing: "ease-out" },
        ) ?? null;
      }
      return;
    }

    taps.current = 0;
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
      <button type="button" className={styles.ornament} aria-label="Tap Santa"
        disabled={loading || falling || hidden} aria-hidden={loading || hidden || undefined} onClick={tapSanta}>
        <Image src={ornamentSrc} alt="" width={137} height={240} unoptimized />
      </button>
      <span className="sr" role="status">{hidden ? "Santa is taking a five-minute break." : ""}</span>
    </span>
  );
}
