"use client";
// /games/ - the hub: card decks up top, party games below.
import { motion } from "framer-motion";
import Link from "next/link";
import { gamePath } from "@/lib/public-pages";
import { useEffect, useMemo, useState } from "react";
import { DECKS, PARTY } from "@/lib/games";
import { CONFIG } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";
import { LiveGameDirectory } from "../LiveGameDirectory";
import "../games.css";
import { Wavy } from "../fx";

const gameCover = (id: string, width: number) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/games/thumbnails/${id}-${width}.webp`;
const ALL_GAMES = [
  ...DECKS.map((game) => ({ id: game.id, name: game.name, line: game.for, kind: "Deck" })),
  ...PARTY.map((game) => ({ id: game.id, name: game.name, line: game.line, kind: "Party game" })),
];
type GameTab = "all" | "solo" | "duo" | "group" | "trending";
const lab = [
  {name:"Housie",line:"One live caller for digital and paper tickets.",href:"/play/?game=housie",style:"housie",mark:"90",mode:"group"},
  {name:"Spot the Switch",line:"Find what changed across two boards of 16 objects.",href:"/playlab/index.html?game=spot",style:"spot",mark:"16",mode:"solo"},
  {name:"Memory Match",line:"Find eight pairs on a shuffled board.",href:"/playlab/index.html?game=memory",style:"memory",mark:"08",mode:"solo"},
  {name:"Word Scramble",line:"Unmix the letters before you peek at the hint.",href:"/playlab/index.html?game=word",style:"word",mark:"Aa",mode:"solo"},
  {name:"Humans vs Sketch Bot",line:"Pass-and-play drawing for four or five people.",href:"/playlab/index.html?game=draw",style:"draw",mark:"✎",mode:"group"},
];
const gameTitle = (id:string) => id==="housie" ? "Housie" : ALL_GAMES.find(g=>g.id===id)?.name ?? id;

export default function GamesPage() {
  const [tab, setTab] = useState<GameTab>("all");
  const [plays, setPlays] = useState<Record<string, number>>({});
  const trending = useMemo(() => [...ALL_GAMES].map((game) => ({ ...game, plays: plays[game.id] ?? 0 }))
    .sort((a, b) => b.plays - a.plays || a.id.localeCompare(b.id)).slice(0, 5), [plays]);
  useEffect(() => {
    if (tab !== "trending") return;
    const sb = getSupabase(); if (!sb) return;
    let active = true;
    const load = () => { void sb.rpc("game_play_counts").then(({ data, error }) => {
      if (!active || error) return;
      setPlays(Object.fromEntries(((data ?? []) as { game_id: string; play_count: number }[]).map((row) => [row.game_id, Number(row.play_count) || 0])));
    }); };
    load(); const timer = window.setInterval(load, 60000);
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [tab]);
  const showDecks = tab === "all" || tab === "duo" || tab === "group";
  const showParty = showDecks;
  const visibleLab = lab.filter(game => tab === "all" || tab === game.mode);
  const visibleParty = PARTY.filter(game => tab !== "duo" || game.min === 2);
  return (
    <div className="wrap">
      <section className="page-hero games-hero">
        <span className="eyebrow">Games from our tables</span>
        <h1>Game night <span className="serif sweep">with friends.</span></h1>
        <p>Join a room from your own phone, or pass one phone around the table.</p>
        <Link href="/play/" className="btn btn-sun">Create or join an online room →</Link>
      </section>

      <nav className="game-filter-tabs" aria-label="Filter games" role="tablist">
        {([ ["all", "All games"], ["solo", "Solo"], ["duo", "Duo"], ["group", "Group"], ["trending", "Trending games"] ] as [GameTab, string][]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`pill ${tab === id ? "on" : ""}${id === "trending" ? " trending-game-tab" : ""}`} onClick={() => setTab(id)}>
            {label}{id === "trending" && <i aria-hidden="true" />}
          </button>
        ))}
      </nav>

      {!!visibleLab.length && <section className="group" aria-label="Featured games">
        <div className="group-head"><h3>Featured games</h3></div>
        <div className="mg-games-features">{visibleLab.map(game => {
          const contents = <><span className={`mg-game-cover ${game.style}`} aria-hidden="true">{game.mark}</span><span className="mg-feature-label"><b>{game.name}</b><small>{game.line}</small></span></>;
          return game.href.startsWith("/playlab/") ? <a key={game.name} href={(process.env.NEXT_PUBLIC_BASE_PATH??"")+game.href}>{contents}</a>
            : <Link key={game.name} href={game.href}>{contents}</Link>;
        })}</div>
      </section>}
      {(tab === "all" || tab === "duo" || tab === "group") && <LiveGameDirectory title={gameTitle} />}

      {tab === "trending" && <section className="group trending-games" aria-labelledby="trending-games-title">
        <div className="group-head"><h3 id="trending-games-title"><Wavy text="Most played right now" /></h3><span>Top 5 · live play counts</span></div>
        <div className="trending-game-list">
          {trending.map((game, i) => (
            <motion.div key={game.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={gamePath(game.id)} prefetch={false} className={`trending-game-row${i === 0 ? " top" : ""}`}>
                <span className="trending-rank">{String(i + 1).padStart(2, "0")}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={gameCover(game.id, 144)} alt="" loading="lazy" decoding="async" />
                <span className="trending-game-copy"><small>{game.kind}</small><b>{game.name}</b><span>{game.line}</span></span>
                <span className="trending-play-count">{game.plays.toLocaleString("en-IN")}<small>plays</small></span>
                <span className="trending-play-track"><i style={{ width: `${Math.max(6, trending[0]?.plays ? game.plays / trending[0].plays * 100 : 6)}%` }} /></span>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>}

      {showDecks && <div className="group">
        <div className="group-head"><h3><Wavy text="Card decks" /></h3><span>{DECKS.length} decks</span></div>
        <div className="deck-grid">
          {DECKS.map((d) => (
            <div key={d.id}>
              <Link href={gamePath(d.id)} prefetch={false} className="deck-tile">
                <motion.div className="deck-face" style={{ background: d.color }} whileHover={{ rotate: -2, y: -4 }} whileTap={{ scale: 0.95, rotate: 2 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="game-cover" src={gameCover(d.id, 360)} srcSet={`${gameCover(d.id, 360)} 360w, ${gameCover(d.id, 540)} 540w`}
                    sizes="(max-width: 720px) 48vw, (max-width: 980px) 32vw, 225px" alt="" loading="lazy" decoding="async" />
                  <small className="deck-count">{d.cards.length} cards</small>
                  <span className="deck-back" aria-hidden="true" style={{ background: d.color }} />
                </motion.div>
                <span className="deck-name">{d.name}</span>
                <span className="deck-for">{d.for}</span>
              </Link>
            </div>
          ))}
        </div>
      </div>}

      {showParty && <div className="group">
        <div className="group-head"><h3><Wavy text="Party games" /></h3><span>{visibleParty.length} games</span></div>
        <div className="party-list">
          {visibleParty.map((p) => (
            <div key={p.id}>
              <Link href={gamePath(p.id)} prefetch={false} className="party-row">
                <motion.span className="party-ic party-cover" whileHover={{ rotate: -6, scale: 1.06 }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={gameCover(p.id, 144)} alt="" loading="lazy" decoding="async" /></motion.span>
                <span className="party-txt"><b>{p.name}</b><span>{p.line}</span><small>{p.players}</small></span>
                <span className="party-go" aria-hidden="true">→</span>
              </Link>
            </div>
          ))}
        </div>
      </div>}

      <section className="sec" style={{ paddingTop: 10 }}>
        <div className="cta-band">
          <div>
            <h2>Play these with <span className="serif">new people.</span></h2>
            <p>Every minglos plan starts with a game, so nobody has to break the ice alone.</p>
            <Link className="btn btn-sun" href="/events/">Find a plan →</Link>
          </div>
          <div className="big-em" aria-hidden="true">🎲</div>
        </div>
      </section>
    </div>
  );
}
