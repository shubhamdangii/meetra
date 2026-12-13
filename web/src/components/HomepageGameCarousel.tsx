"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { gamePath } from "@/lib/public-pages";
import { gameThumbnail, hasLandscapeGameCover } from "@/lib/game-covers";
import styles from "./HomepageTrending.module.css";

type GameCard = { id: string; name: string };

export function HomepageGameCarousel({ games }: { games: readonly GameCard[] }) {
  const track = useRef<HTMLUListElement>(null);
  const motion = useRef({ left: 0, time: 0, settle: 0 });
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const updateEdges = (list: HTMLUListElement) => {
    setAtStart(list.scrollLeft < 2);
    setAtEnd(list.scrollWidth - list.clientWidth - list.scrollLeft < 2);
  };

  useEffect(() => {
    const list = track.current;
    const sample = motion.current;
    if (!list) return;
    const observer = new ResizeObserver(() => updateEdges(list));
    observer.observe(list);
    return () => {
      observer.disconnect();
      window.clearTimeout(sample.settle);
    };
  }, []);

  function onScroll() {
    const list = track.current;
    if (!list) return;
    updateEdges(list);
    const sample = motion.current;
    const now = performance.now();
    const elapsed = Math.max(8, Math.min(40, now - sample.time));
    const velocity = (list.scrollLeft - sample.left) / elapsed;
    sample.left = list.scrollLeft;
    sample.time = now;
    const exposure = Math.min(1, Math.abs(velocity) / 1.5);
    list.style.setProperty("--streak-blur", `${(exposure * 1.8).toFixed(2)}px`);
    list.style.setProperty("--streak-scale", (1 + exposure * .19).toFixed(3));
    list.style.setProperty("--streak-offset", `${(-Math.sign(velocity) * exposure * 5).toFixed(2)}px`);
    window.clearTimeout(sample.settle);
    sample.settle = window.setTimeout(() => {
      list.style.removeProperty("--streak-blur");
      list.style.removeProperty("--streak-scale");
      list.style.removeProperty("--streak-offset");
    }, 90);
  }

  function step(direction: number) {
    const list = track.current;
    const first = list?.children[0] as HTMLElement | undefined;
    const next = list?.children[1] as HTMLElement | undefined;
    if (!list || !first || !next) return;
    list.scrollBy({
      left: direction * (next.offsetLeft - first.offsetLeft),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return <>
    <div className={styles.heading}>
      <h3 id="more-trending-games">More games to play</h3>
      <div className={styles.controls}>
        <Link href="/games/">All games <span aria-hidden="true">→</span></Link>
        <div className={styles.arrows}>
          <button type="button" aria-label="Previous games" aria-controls="home-game-cards" disabled={atStart} onClick={() => step(-1)}>←</button>
          <button type="button" aria-label="Next games" aria-controls="home-game-cards" disabled={atEnd} onClick={() => step(1)}>→</button>
        </div>
      </div>
    </div>
    <ul ref={track} id="home-game-cards" className={styles.cards} aria-labelledby="more-trending-games" tabIndex={0}
      onScroll={onScroll} onKeyDown={event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        step(event.key === "ArrowRight" ? 1 : -1);
      }}>
      {games.map(game => {
        return <li key={game.id}>
          <Link className={styles.card} data-cover={hasLandscapeGameCover(game.id) ? "landscape" : "square"} href={gamePath(game.id)} prefetch={false}>
            <span className={styles.art}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${gameThumbnail(game.id, 360)}`} srcSet={`${gameThumbnail(game.id, 144)} 144w, ${gameThumbnail(game.id, 360)} 360w, ${gameThumbnail(game.id, 540)} 540w`}
                sizes="(max-width: 550px) 37vw, 200px" alt="" loading="lazy" decoding="async" draggable={false} />
            </span>
            <span className={styles.cardName}>{game.name}<span aria-hidden="true">→</span></span>
          </Link>
        </li>;
      })}
    </ul>
  </>;
}
