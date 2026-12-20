"use client";

import { useEffect, useRef } from "react";
import styles from "./SeasonalSleigh.module.css";

const ASSET = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/seasonal/santa-sleigh.png";
// End of December 26 in India.
const END = Date.parse("2026-12-27T00:00:00+05:30");
const REPEAT_DELAY = 25_000;

function position(x: number, y: number, tilt: number) {
  return `translate3d(${x}px,${y}px,0) rotate(${tilt}deg)`;
}

export default function SeasonalSleigh() {
  const sleigh = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const image = sleigh.current;
    if (!image || Date.now() >= END) return;

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let flight: Animation | undefined;
    let flybyTimer: number | undefined;
    let expiryTimer: number | undefined;
    let active = false;
    let escaping = false;
    let effectActive = true;

    function stopFlight() {
      window.clearTimeout(flybyTimer);
      if (flight) {
        flight.onfinish = null;
        flight.cancel();
      }
      flight = undefined;
      active = false;
    }

    function schedule(delay: number) {
      if (motion.matches || document.hidden || Date.now() >= END) return;
      flybyTimer = window.setTimeout(fly, delay);
    }

    function finish() {
      stopFlight();
      schedule(REPEAT_DELAY);
    }

    function fly() {
      const sprite = sleigh.current;
      if (!sprite || motion.matches || document.hidden || Date.now() >= END) return;
      const width = document.documentElement.clientWidth;
      const altitude = Math.min(innerHeight * 0.43, Math.max(115, innerHeight * 0.34));
      active = true;
      escaping = false;
      flight = sprite.animate([
        { transform: position(-sprite.offsetWidth - 10, altitude + 28, -8), opacity: 1 },
        { transform: position(width * 0.30, altitude - 14, -3), opacity: 1, offset: 0.55 },
        { transform: position(width + 18, altitude + 8, 4), opacity: 1 },
      ], { duration: 5_200, fill: "forwards" });
      flight.onfinish = finish;
    }

    function moveAway(event: PointerEvent) {
      const sprite = sleigh.current;
      if (!active || escaping || !sprite || !flight) return;
      if (event.type === "pointermove" && event.pointerType !== "mouse") return;
      if (event.type === "pointerdown" && event.pointerType === "mouse") return;
      const { left, right, top, bottom } = sprite.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) return;

      const from = getComputedStyle(sprite).transform;
      escaping = true;
      flight.onfinish = null;
      flight.cancel();
      flight = sprite.animate([
        { transform: from, opacity: 1 },
        { transform: position(innerWidth + 24, Math.max(-65, top - 140), -15), opacity: 0 },
      ], { duration: 540, easing: "cubic-bezier(.6,.04,.83,.64)", fill: "forwards" });
      flight.onfinish = finish;
    }

    function respectVisibility() {
      stopFlight();
      schedule(1_100);
    }

    function armExpiry() {
      const remaining = END - Date.now();
      if (remaining <= 0) stopFlight();
      else expiryTimer = window.setTimeout(armExpiry, Math.min(remaining, 2_147_483_647));
    }

    image.querySelector("img")?.decode().catch(() => {}).then(() => {
      if (!effectActive) return;
      respectVisibility();
    });
    armExpiry();
    window.addEventListener("pointermove", moveAway, { passive: true });
    window.addEventListener("pointerdown", moveAway, { passive: true });
    document.addEventListener("visibilitychange", respectVisibility);
    motion.addEventListener("change", respectVisibility);
    return () => {
      effectActive = false;
      stopFlight();
      window.clearTimeout(expiryTimer);
      window.removeEventListener("pointermove", moveAway);
      window.removeEventListener("pointerdown", moveAway);
      document.removeEventListener("visibilitychange", respectVisibility);
      motion.removeEventListener("change", respectVisibility);
    };
  }, []);

  return <div className={styles.overlay} aria-hidden="true">
    <div ref={sleigh} className={styles.sleigh} data-seasonal-sleigh>
      {/* Original sleigh artwork by Rocío Lezcano, LottieFiles asset S9p5Oa4vIP (Lottie Simple License). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ASSET} alt="" width={1832} height={426} draggable={false} decoding="async" />
    </div>
  </div>;
}
