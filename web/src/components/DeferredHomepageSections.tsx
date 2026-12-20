"use client";

import { lazy, Suspense, type ReactNode } from "react";
import { useNearby } from "./useNearby";

// Start each import only when its own section nears the viewport.
const HomepageReviews = lazy(() => import("./HomepageReviews"));
const HomepageTrendingGames = lazy(() => import("./HomepageTrendingGames"));

export function DeferredHomepageReviews() {
  const [marker, near] = useNearby<HTMLDivElement>(800);
  return near ? <Suspense fallback={null}><HomepageReviews /></Suspense> : <div ref={marker} aria-hidden="true" />;
}

export function DeferredHomepageTrending({ children }: { children: ReactNode }) {
  const [section, near] = useNearby<HTMLElement>(400);
  const fallback = <>{children}<div className="game-preview" aria-hidden="true" /></>;
  return (
    <section ref={section} className="wrap trend-sec" aria-labelledby="trend-h">
      {near ? <Suspense fallback={fallback}><HomepageTrendingGames defaultPromo={children} /></Suspense> : fallback}
    </section>
  );
}
