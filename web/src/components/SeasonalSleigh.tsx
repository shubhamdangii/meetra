"use client";

import { useEffect, useRef } from "react";
import { afterWindowLoad } from "@/lib/after-window-load";
import { responsiveImage } from "@/lib/responsive-images";
import styles from "./SeasonalSleigh.module.css";

const ASSET = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/seasonal/santa-sleigh.webp";
const artworkSizes = responsiveImage(ASSET, "(max-width: 340px) 156px, (max-width: 652px) 46vw, 300px");
// The overlay is small even on desktop. Keep the original as a fallback for builds without derivatives.
const artworkSrcSet = artworkSizes.srcSet?.split(", ").filter(candidate => !candidate.startsWith(ASSET + " ")).join(", ");
// End of December 26 in India.
const END = Date.parse("2026-12-27T00:00:00+05:30");
const INTERVAL = 6_000;
const LAST_FLIGHT_KEY = "minglos-seasonal-sleigh-last-start";
const EDGES = ["left", "right", "top", "bottom"] as const;
type Point = [number, number];

function edgePoint(edge: typeof EDGES[number], width: number, height: number, margin: number): Point {
  const offset = Math.random() * 0.76 + 0.12;
  switch (edge) {
    case "left": return [-margin, height * offset];
    case "right": return [width + margin, height * offset];
    case "top": return [width * offset, -margin];
    case "bottom": return [width * offset, height + margin];
  }
}

function position([x, y]: Point, tilt: number) {
  return `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${tilt}deg)`;
}

function curvedPath(start: Point, end: Point, width: number, height: number) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  const bend = Math.min(width, height) * (0.16 + Math.random() * 0.14) * (Math.random() < 0.5 ? -1 : 1);
  const centerX = (start[0] + end[0]) / 2;
  const centerY = (start[1] + end[1]) / 2;
  const midX = Math.max(width * 0.16, Math.min(width * 0.84, centerX - dy / length * bend));
  const midY = Math.max(height * 0.16, Math.min(height * 0.84, centerY + dx / length * bend));
  const controlX = 2 * midX - centerX;
  const controlY = 2 * midY - centerY;
  const direction = dx >= 0 ? 1 : -1;
  return Array.from({ length: 17 }, (_, index) => {
    const t = index / 16;
    const u = 1 - t;
    const point: Point = [
      u * u * start[0] + 2 * u * t * controlX + t * t * end[0],
      u * u * start[1] + 2 * u * t * controlY + t * t * end[1],
    ];
    const tangentX = u * (controlX - start[0]) + t * (end[0] - controlX);
    const tangentY = u * (controlY - start[1]) + t * (end[1] - controlY);
    const angle = Math.atan2(direction * tangentY, direction * tangentX) * 180 / Math.PI;
    return { point, tilt: Math.max(-78, Math.min(78, angle)) };
  });
}

function flightTime() {
  return performance.timeOrigin + performance.now();
}

export default function SeasonalSleigh() {
  const sleigh = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = sleigh.current;
    if (!container || Date.now() >= END) return;
    const sprite = container;
    const images = Array.from(sprite.querySelectorAll("img"));

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let flight: Animation | undefined;
    let startTimer: number | undefined;
    let expiryTimer: number | undefined;
    let sequence = 0;
    let previousEdge: typeof EDGES[number] | undefined;
    let target: { point: Point; tilt: number } | undefined;
    let escaping = false;
    let lastStarted = 0;
    try {
      lastStarted = Math.min(flightTime(), Number(window.sessionStorage.getItem(LAST_FLIGHT_KEY)) || 0);
    } catch { /* The in-page timer still works without storage. */ }

    function stopFlight() {
      if (flight) {
        flight.onfinish = null;
        flight.cancel();
      }
      flight = undefined;
      target = undefined;
      delete sprite.dataset.flying;
    }

    function stop() {
      sequence++;
      window.clearTimeout(startTimer);
      stopFlight();
    }

    function fly() {
      if (motion.matches || document.hidden || Date.now() >= END) return;
      stopFlight();
      const width = document.documentElement.clientWidth;
      const height = innerHeight;
      const margin = sprite.offsetWidth / 2 + 18;
      const entryEdges = EDGES.filter(edge => edge !== previousEdge);
      const entry = entryEdges[Math.floor(Math.random() * entryEdges.length)];
      const exitEdges = EDGES.filter(edge => edge !== entry);
      const exit = exitEdges[Math.floor(Math.random() * exitEdges.length)];
      previousEdge = entry;

      const start = edgePoint(entry, width, height, margin);
      const end = edgePoint(exit, width, height, margin);
      const path = curvedPath(start, end, width, height);
      sprite.dataset.facing = end[0] >= start[0] ? "right" : "left";
      sprite.dataset.flying = "";
      target = path[path.length - 1];
      escaping = false;
      flight = sprite.animate(path.map(({ point, tilt }) => ({
        transform: position(point, tilt), opacity: 1,
      })), { duration: 2_850, fill: "none" });
      lastStarted = flightTime();
      try { window.sessionStorage.setItem(LAST_FLIGHT_KEY, String(lastStarted)); }
      catch { /* The in-page timer still works without storage. */ }
      flight.onfinish = stopFlight;
    }

    function moveAway(event: PointerEvent) {
      if (!target || !flight || escaping || !sprite) return;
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
        { transform: position(target.point, target.tilt - 12), opacity: 0 },
      ], { duration: 430, easing: "cubic-bezier(.6,.04,.83,.64)", fill: "none" });
      flight.onfinish = stopFlight;
    }

    function schedule(minimumDelay = 0) {
      const delay = Math.max(minimumDelay, lastStarted + INTERVAL - flightTime());
      startTimer = window.setTimeout(() => {
        if (motion.matches || document.hidden || Date.now() >= END) return;
        fly();
        schedule();
      }, delay);
    }

    async function refresh() {
      stop();
      if (motion.matches || document.hidden || Date.now() >= END) return;
      const current = sequence;
      for (const image of images) {
        if (image.getAttribute("src")) continue;
        if (artworkSizes.sizes && artworkSrcSet) {
          image.sizes = artworkSizes.sizes;
          image.srcset = artworkSrcSet;
        }
        image.src = ASSET;
      }
      try { await Promise.all(images.map(image => image.decode())); }
      catch { return; }
      if (current !== sequence || Date.now() >= END) return;
      schedule(lastStarted ? 0 : 750);
    }

    function armExpiry() {
      const remaining = END - Date.now();
      if (remaining <= 0) stop();
      else expiryTimer = window.setTimeout(armExpiry, Math.min(remaining, 2_147_483_647));
    }

    const stopInitialRefresh = afterWindowLoad(() => void refresh());
    armExpiry();
    window.addEventListener("pointermove", moveAway, { passive: true });
    window.addEventListener("pointerdown", moveAway, { passive: true });
    document.addEventListener("visibilitychange", refresh);
    motion.addEventListener("change", refresh);
    return () => {
      stopInitialRefresh();
      stop();
      window.clearTimeout(expiryTimer);
      window.removeEventListener("pointermove", moveAway);
      window.removeEventListener("pointerdown", moveAway);
      document.removeEventListener("visibilitychange", refresh);
      motion.removeEventListener("change", refresh);
    };
  }, []);

  return <div className={styles.overlay} aria-hidden="true">
    <div ref={sleigh} className={styles.sleigh} data-seasonal-sleigh>
      {/* Rocío Lezcano, LottieFiles asset S9p5Oa4vIP (Lottie Simple License). */}
      <div className={styles.art}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.reindeer} alt="" width={760} height={177} decoding="async" fetchPriority="low" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.santa} alt="" width={760} height={177} decoding="async" fetchPriority="low" />
      </div>
    </div>
  </div>;
}
