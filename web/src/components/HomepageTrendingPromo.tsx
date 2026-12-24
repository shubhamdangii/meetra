import Link from "next/link";
import { gameThumbnail } from "@/lib/game-covers";
import { gamePath } from "@/lib/public-pages";
import { DEFAULT_TRENDING_GAME, trendingCover } from "@/lib/trending-games";
import { Reveal } from "./ui";

// Snowflakes: fixed positions (same on server and phone, so no hydration mismatch), drift only with motion allowed.
const FLAKES = [[6, 0, 9], [14, -3, 11], [23, -7, 8], [31, -1, 12], [42, -5, 10], [53, -2, 9], [61, -8, 13], [70, -4, 10], [78, -6, 12], [87, -1, 9], [94, -5, 11]];

export function HomepageTrendingPromo({ game }: { game: { id: string; name: string; description: string } }) {
  const isSanta = game.id === DEFAULT_TRENDING_GAME;
  const cover = trendingCover(game.id);
  const gameHref = gamePath(game.id);
  return (
    <Reveal className="trend">
      {isSanta && <span className="trend-snow" aria-hidden="true">
        {FLAKES.map(([x, d, s], k) => <i key={k} style={{ left: `${x}%`, animationDelay: `${d}s`, animationDuration: `${s}s` }} />)}
      </span>}
      <div className="trend-txt">
        <span className="trend-tag"><b aria-hidden="true" />Trending now</span>
        <h2 id="trend-h">{isSanta ? "Secret Santa 🎅" : game.name}</h2>
        <p>{isSanta ? "Draw names, keep it secret, reveal on the big day. Play on one phone or online with friends." : game.description}</p>
        <div className="trend-ctas">
          <Link prefetch={false} className="btn btn-sun btn-arrow" href={gameHref}>Play Now <span className="btn-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14" /><path d="m13 6 6 6-6 6" />
          </svg></span></Link>
          <Link prefetch={false} className="trend-link" href={isSanta ? "/santa/" : `/play/?game=${game.id}`}>Play online with friends</Link>
        </div>
      </div>
      <Link prefetch={false} href={gameHref} className="trend-art" aria-label={`Open ${game.name}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} srcSet={`${gameThumbnail(game.id, 360)} 360w, ${gameThumbnail(game.id, 540)} 540w`} sizes="(max-width: 600px) 70vw, 440px" alt="" loading="lazy" decoding="async" />
      </Link>
    </Reveal>
  );
}
