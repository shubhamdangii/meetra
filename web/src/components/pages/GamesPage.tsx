"use client";
// /games/ - the hub: card decks up top, party games below.
import { motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DECKS, PARTY } from "@/lib/games";
import { CONFIG } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";
import { Wavy } from "../fx";

const gameCover = (id: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/games/${id}.webp`;
const ALL_GAMES = [
  ...DECKS.map((game) => ({ id: game.id, name: game.name, line: game.for, kind: "Deck" })),
  ...PARTY.map((game) => ({ id: game.id, name: game.name, line: game.line, kind: "Party game" })),
];
type GameTab = "all" | "decks" | "party" | "trending";

export default function GamesPage() {
  const [tab, setTab] = useState<GameTab>("all");
  const [plays, setPlays] = useState<Record<string, number>>({});
  const trending = useMemo(() => [...ALL_GAMES].map((game) => ({ ...game, plays: plays[game.id] ?? 0 }))
    .sort((a, b) => b.plays - a.plays || a.id.localeCompare(b.id)).slice(0, 5), [plays]);
  useEffect(() => {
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
  }, []);
  const showDecks = tab === "all" || tab === "decks";
  const showParty = tab === "all" || tab === "party";
  return (
    <div className="wrap">
      <section className="page-hero games-hero">
        <span className="eyebrow">Games from our tables</span>
        <h1>One phone. <span className="serif sweep">Whole table plays.</span></h1>
        <p>Pick a deck, read a card, pass it round. These are the games our hosts bring to dinner, free for your next hangout too.</p>
      </section>

      <nav className="game-filter-tabs" aria-label="Filter games" role="tablist">
        {([ ["all", "All games"], ["decks", "Card decks"], ["party", "Party games"], ["trending", "Trending games"] ] as [GameTab, string][]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`pill ${tab === id ? "on" : ""}${id === "trending" ? " trending-game-tab" : ""}`} onClick={() => setTab(id)}>
            {label}{id === "trending" && <i aria-hidden="true" />}
          </button>
        ))}
      </nav>

      {tab === "trending" && <section className="group trending-games" aria-labelledby="trending-games-title">
        <div className="group-head"><h3 id="trending-games-title"><Wavy text="Most played right now" /></h3><span>Top 5 · live play counts</span></div>
        <div className="trending-game-list">
          {trending.map((game, i) => (
            <motion.div key={game.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={`/game/?id=${game.id}`} className={`trending-game-row${i === 0 ? " top" : ""}`}>
                <span className="trending-rank">{String(i + 1).padStart(2, "0")}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={gameCover(game.id)} alt="" loading="lazy" />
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
          {DECKS.map((d, i) => (
            <motion.div key={d.id} initial={{ opacity: 0, y: 30, rotate: i % 2 ? 3 : -3 }} whileInView={{ opacity: 1, y: 0, rotate: 0 }}
              viewport={{ once: true }} transition={{ type: "spring", stiffness: 180, damping: 18, delay: (i % 2) * 0.06 }}>
              <Link href={`/game/?id=${d.id}`} className="deck-tile">
                <motion.div className="deck-face" style={{ background: d.color }} whileHover={{ rotate: -2, y: -4 }} whileTap={{ scale: 0.95, rotate: 2 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="game-cover" src={gameCover(d.id)} alt="" loading="lazy" />
                  <small className="deck-count">{d.cards.length} cards</small>
                  <span className="deck-back" aria-hidden="true" style={{ background: d.color }} />
                </motion.div>
                <span className="deck-name">{d.name}</span>
                <span className="deck-for">{d.for}</span>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>}

      {showParty && <div className="group">
        <div className="group-head"><h3><Wavy text="Party games" /></h3><span>{PARTY.length} games</span></div>
        <div className="party-list">
          {PARTY.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, x: i % 2 ? 30 : -30 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, margin: "0px 0px -30px 0px" }}
              transition={{ type: "spring", stiffness: 220, damping: 22 }}>
              <Link href={`/game/?id=${p.id}`} className="party-row">
                <motion.span className="party-ic party-cover" whileHover={{ rotate: -6, scale: 1.06 }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={gameCover(p.id)} alt="" loading="lazy" /></motion.span>
                <span className="party-txt"><b>{p.name}</b><span>{p.line}</span><small>{p.players}</small></span>
                <span className="party-go" aria-hidden="true">→</span>
              </Link>
            </motion.div>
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
