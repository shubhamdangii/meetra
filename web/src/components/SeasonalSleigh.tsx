"use client";

import { useEffect, useRef } from "react";
import styles from "./SeasonalSleigh.module.css";

const ASSET = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/seasonal/santa-sleigh.webp";
// End of December 26 in India.
const END = Date.parse("2026-12-27T00:00:00+05:30");
const INTERVAL = 3_000;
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

export default function SeasonalSleigh() {
  const sleigh = useRef<HTMLDivElement>(null);
  const artwork = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const container = sleigh.current;
    const artworkImage = artwork.current;
    if (!container || !artworkImage || Date.now() >= END) return;
    const sprite = container;
    const image = artworkImage;

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let flight: Animation | undefined;
    let startTimer: number | undefined;
    let interval: number | undefined;
    let expiryTimer: number | undefined;
    let sequence = 0;
    let previousEdge: typeof EDGES[number] | undefined;
    let target: { point: Point; tilt: number } | undefined;
    let escaping = false;

    function stopFlight() {
      if (flight) {
        flight.onfinish = null;
        flight.cancel();
      }
      flight = undefined;
      target = undefined;
    }

    function stop() {
      sequence++;
      window.clearTimeout(startTimer);
      window.clearInterval(interval);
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
      const middle: Point = [
        Math.max(width * 0.12, Math.min(width * 0.88, (start[0] + end[0]) / 2)),
        Math.max(height * 0.12, Math.min(height * 0.88, (start[1] + end[1]) / 2)),
      ];
      const right = end[0] >= start[0];
      const direction = right ? 1 : -1;
      const startTilt = Math.atan2(direction * (middle[1] - start[1]), direction * (middle[0] - start[0])) * 180 / Math.PI;
      const endTilt = Math.atan2(direction * (end[1] - middle[1]), direction * (end[0] - middle[0])) * 180 / Math.PI;
      sprite.dataset.facing = right ? "right" : "left";
      target = { point: end, tilt: endTilt };
      escaping = false;
      flight = sprite.animate([
        { transform: position(start, startTilt), opacity: 1 },
        { transform: position(middle, (startTilt + endTilt) / 2), opacity: 1 },
        { transform: position(end, endTilt), opacity: 1 },
      ], { duration: 2_520, fill: "none" });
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

    async function refresh() {
      stop();
      if (motion.matches || document.hidden || Date.now() >= END) return;
      const current = sequence;
      if (!image.getAttribute("src")) image.src = ASSET;
      try { await image.decode(); }
      catch { return; }
      if (current !== sequence || Date.now() >= END) return;
      startTimer = window.setTimeout(() => {
        fly();
        interval = window.setInterval(fly, INTERVAL);
      }, 750);
    }

    function armExpiry() {
      const remaining = END - Date.now();
      if (remaining <= 0) stop();
      else expiryTimer = window.setTimeout(armExpiry, Math.min(remaining, 2_147_483_647));
    }

    void refresh();
    armExpiry();
    window.addEventListener("pointermove", moveAway, { passive: true });
    window.addEventListener("pointerdown", moveAway, { passive: true });
    document.addEventListener("visibilitychange", refresh);
    motion.addEventListener("change", refresh);
    return () => {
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
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={artwork} alt="" width={760} height={177} draggable={false} decoding="async" />
    </div>
  </div>;
}
