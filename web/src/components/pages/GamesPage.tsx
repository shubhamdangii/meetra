"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { gamePath } from "@/lib/public-pages";
import { useEffect, useMemo, useState } from "react";
import { DECKS, PARTY } from "@/lib/games";
import { EXTRA_GAMES } from "@/lib/extra-games";
import { gameThumbnail, hasLandscapeGameCover } from "@/lib/game-covers";
import { getSupabase } from "@/lib/supabase";
import { LiveGameDirectory } from "../LiveGameDirectory";
import "../games.css";
import { Wavy } from "../fx";

const ALL_GAMES = [
  ...DECKS.map((game) => ({ id: game.id, name: game.name, line: game.for, kind: "Deck" })),
  ...PARTY.map((game) => ({ id: game.id, name: game.name, line: game.line, kind: "Party game" })),
];
type GameMode = "all" | "local" | "online";
type GameTab = "all" | "party" | "solo" | "duo" | "group" | "trending";
const gameTitle = (id:string) => ALL_GAMES.find(g=>g.id===id)?.name ?? EXTRA_GAMES.find(g=>g.id===id)?.name ?? id;

function GameTile({ id, name, line, label, color }: { id: string; name: string; line: string; label: string; color?: string }) {
  const reduceMotion = useReducedMotion();
  return (
    <Link href={gamePath(id)} prefetch={false} className="deck-tile">
      <motion.div className="deck-face" data-cover={hasLandscapeGameCover(id) ? "landscape" : "square"} style={{ backgroundColor: color }}
        whileHover={reduceMotion ? undefined : { rotate: -2, y: -4 }}
        whileTap={reduceMotion ? undefined : { scale: 0.97 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="game-cover" src={gameThumbnail(id, 360)}
          srcSet={`${gameThumbnail(id, 360)} 360w, ${gameThumbnail(id, 540)} 540w`}
          sizes="(max-width: 720px) 48vw, (max-width: 980px) 32vw, 225px" alt="" loading="lazy" decoding="async" />
        <small className="deck-count">{label}</small>
      </motion.div>
      <span className="deck-name">{name}</span>
      <span className="deck-for">{line}</span>
      <span className="mg-game-mode-tag">{id === "housie" || ALL_GAMES.some(g => g.id === id) ? "One phone · Online" : "One phone"}</span>
    </Link>
  );
}

export default function GamesPage() {
  // Static export renders before React can accept input. Keep filters inert
  // only until hydration completes so early keystrokes cannot be lost.
  const [interactive, setInteractive] = useState(false);
  useEffect(() => { setInteractive(true); }, []);
  const [tab, setTab] = useState<GameTab>("all");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<GameMode>("all");
  const matches = (game: { id: string; name: string; line: string }) => {
    const online = game.id === "housie" || ALL_GAMES.some(g => g.id === game.id);
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (mode !== "online" || online) && words.every(word => (game.name + " " + game.line).toLowerCase().includes(word));
  };
  const reset = () => { setQuery(""); setTab("all"); setMode("all"); };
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
  const visibleDecks = showDecks ? DECKS.filter(game => matches({ ...game, line: game.for })) : [];
  const visibleParty = tab === "solo" ? [] : PARTY.filter(game => (tab !== "duo" || game.min === 2) && matches(game));
  const visibleExtra = EXTRA_GAMES.filter(game =>
    (tab === "all" || ((tab === "party" || tab === "group") && game.mode === "group")
      || (tab === "duo" && game.id === "housie") || tab === game.mode) && matches(game));
  const visibleGames = [...visibleExtra, ...visibleParty];
  const visibleTrending = trending.filter(matches);
  const total = tab === "trending" ? visibleTrending.length : visibleDecks.length + visibleGames.length;
  return (
    <div className="wrap" data-ui-polish="games">
      <section className="page-hero games-hero">
        <span className="eyebrow">Games from our tables</span>
        <h1>Game night <span className="serif sweep">with friends.</span></h1>
        <p>Join a room from your own phone, or pass one phone around the table.</p>
        <Link href="/play/" className="btn btn-sun">Create or join an online room →</Link>
      </section>

      <section className="mg-game-discovery" aria-label="Find games">
        <label className="mg-game-search">Search games<input type="search" placeholder="Search by game or type" disabled={!interactive} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="mg-game-mode">Play mode<select disabled={!interactive} value={mode} onChange={e => setMode(e.target.value as GameMode)}><option value="all">All modes</option><option value="local">One phone</option><option value="online">Online room</option></select></label>
      </section>
      <div className="game-filter-tabs" aria-label="Filter games" role="group">
        {([ ["all", "All Games"], ["party", "Party Games"], ["trending", "Trending"], ["solo", "Solo"], ["duo", "Duo"], ["group", "Groups"] ] as [GameTab, string][]).map(([id, label]) => (
          <button key={id} type="button" disabled={!interactive} aria-pressed={tab === id} className={`pill ${tab === id ? "on" : ""}${id === "trending" ? " trending-game-tab" : ""}`} onClick={() => setTab(id)}>
            {label}{id === "trending" && <i aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div className="mg-game-results"><span role="status">{total} {total === 1 ? "game" : "games"}</span>{(query || tab !== "all" || mode !== "all") && <button type="button" className="linkish" onClick={reset}>Clear game filters</button>}</div>
      {mode !== "local" && !query.trim() && (tab === "all" || tab === "duo" || tab === "group") && <LiveGameDirectory title={gameTitle} />}
      {total === 0 && <section className="panel mg-game-empty"><h2>No games match</h2><p>Try another search, player group or play mode.</p><button className="btn btn-white" onClick={reset}>Show all games</button></section>}

      {tab === "trending" && total > 0 && <section className="group trending-games" aria-labelledby="trending-games-title">
        <div className="group-head"><h3 id="trending-games-title"><Wavy text="Most played right now" /></h3><span>Top 5 · live play counts</span></div>
        <div className="deck-grid">
          {visibleTrending.map((game) => (
            <GameTile key={game.id} {...game} label={`#${trending.findIndex(g => g.id === game.id) + 1} · ${game.plays.toLocaleString("en-IN")} plays`} />
          ))}
        </div>
      </section>}

      {visibleDecks.length > 0 && <div className="group">
        <div className="group-head"><h3><Wavy text="Card decks" /></h3><span>{visibleDecks.length} decks</span></div>
        <div className="deck-grid">
          {visibleDecks.map((game) => (
            <GameTile key={game.id} id={game.id} name={game.name} line={game.for} color={game.color}
              label={`${game.cards.length} cards`} />
          ))}
        </div>
      </div>}

      {tab !== "trending" && !!visibleGames.length && <div className="group">
        <div className="group-head"><h3><Wavy text={tab === "solo" ? "Solo games" : tab === "duo" ? "Duo games" : tab === "all" ? "Games" : "Party games"} /></h3><span>{visibleGames.length} games</span></div>
        <div className="deck-grid">
          {visibleGames.map((game) => (
            <GameTile key={game.id} {...game} label={game.players} />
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

