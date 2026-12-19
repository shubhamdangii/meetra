"use client";
import { gaEvent } from "@/lib/ga4";
import "../games.css";
// /game/?id=… - plays one deck or one party game on a single phone.
// Everything runs on this device; names are kept only in this browser.
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { burst, burstFrom, buzz } from "../fx";
import { noteGamePlayed } from "../xp";
import { CONFIG } from "@/lib/config";
import { gamePath } from "@/lib/public-pages";
import { useSeoHead } from "@/lib/useSeoHead";
import { GameSession, useGameState, clearGameRound } from "@/lib/game-session";
import { EXTRA_GAMES } from "@/lib/extra-games";
import { ExtraGamePage } from "../ExtraGamePage";
import { useGameExitGuard } from "../useGameExitGuard";
import { GAME_GUIDES } from "@/lib/game-guides";
import { store } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import {
  ANTAKSHARI_LETTERS, CHARADES, DECKS, TABOO, TRIVIA, WORD_THEMES, EMOJI_CLUES, HEADS_UP, HOT_SEAT, PARTY, SANTA_THEMES, SPEED_PROMPTS, SPIN_TASKS, STORY_STARTS,
  UNDERCOVER_PAIRS, VOTE_Q, WYR, type Deck, type Party,
} from "@/lib/games";

const shuffle = <T,>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function randomSessionId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function recordGamePlay(gameId: string) {
  gaEvent("game_start");
  const key = `minglos-game-session:${gameId}`;
  let session: { id: string; at: number } | null = null;
  try { session = JSON.parse(sessionStorage.getItem(key) ?? "null") as { id: string; at: number } | null; } catch { /* use a fresh anonymous id */ }
  if (!session || Date.now() - session.at >= 30 * 60 * 1000) session = { id: randomSessionId(), at: Date.now() };
  try { sessionStorage.setItem(key, JSON.stringify(session)); } catch { /* game play still counts without browser storage */ }
  void Promise.resolve(getSupabase()?.rpc("record_game_play", { p_game_id: gameId, p_session_id: session.id })).catch(() => {});
}

export default function GamePage({ gameId }: { gameId?: string }) {
  return gameId ? <GameContent id={gameId} /> : <LegacyGame />;
}

function LegacyGame() {
  const id = useSearchParams().get("id") ?? "";
  return <GameContent id={id} legacy />;
}

function GameContent({ id, legacy = false }: { id: string; legacy?: boolean }) {
  const deck = DECKS.find((d) => d.id === id);
  const party = PARTY.find((p) => p.id === id);
  // tab title for this game ("Two Truths & a Lie · Games · minglos")
  const extra = EXTRA_GAMES.find(game => game.id === id);
  const gameName = deck?.name ?? party?.name ?? extra?.name;
  useSeoHead(gameName && legacy ? { title: `${gameName} · Games · ${CONFIG.brand}`, canonical: CONFIG.siteUrl + gamePath(id) } : null);
  if (extra) return <ExtraGamePage key={id} game={extra} />;
  if (!deck && !party) return (
    <section className="wrap page-hero"><h1>That game <span className="serif">rolled away.</span></h1><p>Pick another one.</p>
      <div style={{ marginTop: 24 }}><Link className="btn btn-sun" href="/games/">All games →</Link></div></section>
  );
  return (
    <div className="wrap game-wrap" onClickCapture={noDoubleTap}>
      <Link className="btn btn-white btn-sm back-btn" href="/games/">‹ All games</Link>
      <Link className="ss-online" href={id === "secret-santa" ? "/santa/" : `/play/?game=${id}`}>
          <b>Play online with friends</b>
          <span>Share a room code. Each friend plays from their own phone.</span>
      </Link>
      <GameSession key={id} id={id} intro={deck ? <Head eyebrow={`${deck.name} · card deck`} title={deck.name} line={deck.blurb} /> : <Head eyebrow={`Party mode · ${party!.players}`} title={party!.name} line={party!.line} />}>{deck ? <DeckGame key={id} d={deck} /> : <PartyGame key={id} p={party!} />}</GameSession>
    </div>
  );
}

/* ---------------- shared bits ---------------- */
function usePlayers() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { const raw = store.get<unknown>("mt-players", []); const safe = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string").map(v => v.trim().slice(0, 18)).filter(Boolean).slice(0, 30) : []; setNames(safe.filter((v,i,list) => list.findIndex(n => n.toLowerCase() === v.toLowerCase()) === i)); }, []);
  const save = (n: string[]) => { setNames(n); store.set("mt-players", n); };
  return { names, add: (n: string) => { const t = n.trim().slice(0, 18); if (t && !names.some(x => x.toLowerCase() === t.toLowerCase())) save([...names, t]); }, remove: (n: string) => save(names.filter((x) => x !== n)) };
}

function Players({ pl, min, max }: { pl: ReturnType<typeof usePlayers>; min: number; max?: number }) {
  const [problem, setProblem] = useState("");
  max ??= 30;
  const full = pl.names.length >= max;
  const [v, setV] = useState("");
  return (
    <div className="gm-players">
      <form className="gm-add" onSubmit={(e) => { e.preventDefault();
        const next = v.trim();
        if (!next) return setProblem("Enter a player name.");
        if (pl.names.some(n => n.toLowerCase() === next.toLowerCase())) return setProblem("That name is taken. Add an initial or nickname.");
        setProblem(""); pl.add(next); setV(""); buzz(); }}>
        <input value={v} onChange={(e) => { setProblem(""); setV(e.target.value); }} placeholder="Add a name" aria-label="Player name" maxLength={18} disabled={full} />
        <button className="btn btn-ink btn-sm" type="submit" disabled={full}>+ Add</button>
      </form>
      {problem && <p role="alert">{problem}</p>}
      <div className="gm-names">
        <AnimatePresence>
          {pl.names.map((n) => (
            <motion.button key={n} layout initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="pill" type="button" onClick={() => pl.remove(n)} aria-label={`Remove ${n}`}>
              {n} <span className="muted">×</span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <p className="fine">{pl.names.length < min ? `Add at least ${min} names. ` : max && pl.names.length > max ? `Too many names, ${max} at most. ` : `${pl.names.length} playing${full ? ", that is the most" : ""}. `}Names stay on this phone only.</p>
    </div>
  );
}

function useTimer(onEnd?: () => void) {
  const [deadline, setDeadline] = useGameState<number | null>("engine.timer", null);
  const [left, setLeft] = useState(() => deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0);
  const end = useRef(onEnd); end.current = onEnd;
  const active = useRef(deadline); active.current = deadline;
  const finish = useCallback(() => {
    const at = active.current;
    if (at === null || Date.now() < at) return false;
    active.current = null; setDeadline(null); setLeft(0); end.current?.(); buzz(200); return true;
  }, [setDeadline]);
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => { if (!finish()) setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))); };
    tick(); const timer = setInterval(tick, 200);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [deadline, finish]);
  return { left, run: deadline !== null && left > 0,
    start: (s: number) => { const at = Date.now() + s * 1000; active.current = at; setLeft(s); setDeadline(at); },
    stop: () => { active.current = null; setDeadline(null); setLeft(0); },
    expired: () => active.current !== null && finish() };
}

function Ring({ left, total }: { left: number; total: number }) {
  const r = 34, C = 2 * Math.PI * r;
  return (
    <div role="timer" aria-label={`${left} seconds remaining`} className={`gm-ring ${left <= 5 && left > 0 ? "hurry" : ""}`}>
      <svg viewBox="0 0 80 80"><circle cx="40" cy="40" r={r} className="bg" /><circle cx="40" cy="40" r={r} className="fg" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - left / total) }} /></svg>
      <b>{left}</b>
    </div>
  );
}

function Head({ eyebrow, title, line }: { eyebrow: string; title: string; line: string }) {
  return <section className="gm-head"><span className="eyebrow">{eyebrow}</span><h1>{title}<i style={{ color: "var(--pink)" }}>.</i></h1><p>{line}</p></section>;
}

function How({ steps, id }: { steps: string[]; id: string }) {
  const guide = GAME_GUIDES[id];
  return <details className="acc gm-how"><summary>How to play · rules &amp; do’s / don’ts</summary><div className="acc-body">
    <p>One phone for the group. Take turns and keep secret screens away from other players.</p>
    <h3>How to play</h3><ol>{steps.map(s => <li key={s}>{s}</li>)}</ol>
    <h3>Rules &amp; scoring</h3><ul>{guide.rules.map(s => <li key={s}>{s}</li>)}</ul>
    <h3>Do</h3><ul><li>Agree on teams, language and any house rules before starting.</li><li>Let anyone skip a personal question or dare without explaining.</li>{guide.dos.map(s => <li key={s}>{s}</li>)}</ul>
    <h3>Don’t</h3><ul><li>Don’t pressure, insult or record anyone without permission.</li><li>Don’t share private messages, photos or someone else’s secrets.</li>{guide.donts.map(s => <li key={s}>{s}</li>)}</ul>
    <p className="fine">Progress stays in this browser tab through a refresh when storage is available. Timers keep running while the phone is in the background. Closing the tab can clear the round. Secret Santa draws also stay on this device until replaced.</p>
  </div></details>;
}

/** Big card that flips in from the side every time `k` changes. */
function FlipCard({ k, children, color = "#fff", dir = 1 }: { k: string | number; children: React.ReactNode; color?: string; dir?: number }) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <div className="gm-stage"><div className="gm-card" style={{ ["--cc" as string]: color }}>{children}</div></div>;
  return (
    <div className="gm-stage">
      <AnimatePresence mode="popLayout" custom={dir}>
        <motion.div key={k} className="gm-card" style={{ ["--cc" as string]: color }}
          initial={{ x: dir * 260, rotate: dir * 14, opacity: 0, scale: 0.9 }} animate={{ x: 0, rotate: 0, opacity: 1, scale: 1 }}
          exit={{ pointerEvents: "none", x: -dir * 300, rotate: -dir * 16, opacity: 0, transition: { duration: 0.25 } }} transition={{ type: "spring", stiffness: 260, damping: 24 }}>
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ---------------- card decks ---------------- */
function DeckGame({ d }: { d: Deck }) {
  const pl = usePlayers();
  const kinds = Object.keys(d.kinds);
  const [on, setOn] = useGameState<string[]>("engine.DeckGame.on", kinds);
  const [playing, setPlaying] = useGameState("engine.DeckGame.playing", false);
  const [order, setOrder] = useGameState<number[]>("engine.DeckGame.order", []);
  const [i, setI] = useGameState("engine.DeckGame.i", 0); const [dir, setDir] = useGameState("engine.DeckGame.dir", 1); const [answered, setAnswered] = useGameState<number[]>("engine.DeckGame.answered", []);
  useGameExitGuard(playing && i < order.length);
  const pool = useMemo(() => d.cards.map((c, n) => [c, n] as const).filter(([c]) => on.includes(c.k)).map(([, n]) => n), [d, on]);
  const start = () => {
    if (!pool.length) return;
    // Warm-ups first, the rest shuffled.
    const warm = shuffle(pool.filter((n) => d.cards[n].k === "warm")), rest = shuffle(pool.filter((n) => d.cards[n].k !== "warm"));
    setOrder([...warm.slice(0, 3), ...shuffle([...warm.slice(3), ...rest])]); setI(0); setAnswered([]); setPlaying(true); buzz(); noteGamePlayed(d.id); recordGamePlay(d.id);
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
  };
  const go = (n: number, keep = false) => { setDir(n); if (keep) setAnswered(a => a.includes(i) ? a : [...a, i]); setI((x) => Math.max(0, Math.min(order.length, x + n))); buzz(); };

  if (!playing) return (
    <>
      <Head eyebrow={`${d.name} · card deck`} title={d.name} line={d.blurb} />
      <div className="panel gm-setup">
        <h3>Who&apos;s playing? <small className="muted">(optional)</small></h3>
        <Players pl={pl} min={0} />
        {kinds.length > 1 && <>
          <h3 style={{ marginTop: 18 }}>Which cards?</h3>
          <div className="gm-kinds">
            {kinds.map((k) => (
              <motion.button key={k} type="button" whileTap={{ scale: 0.9 }} className={`pill ${on.includes(k) ? "on" : ""}`}
                onClick={() => setOn((o) => o.includes(k) ? (o.length > 1 ? o.filter((x) => x !== k) : o) : [...o, k])}>
                <i className="kdot" style={{ background: d.kinds[k].dot }} /> {d.kinds[k].label}
              </motion.button>
            ))}
          </div>
        </>}
        <button className="btn btn-sun btn-block" style={{ marginTop: 22 }} onClick={start}>▶ Start playing · {pool.length} cards</button>
      </div>
      <How id={d.id} steps={["Pull a card. Read it out. Answer it, or pass it on.", "Skipping is always allowed. No follow-ups unless they want them.", "One answer at a time. Phones face down (except this one).", "What's said at the table stays at the table."]} />
    </>
  );

  const done = i >= order.length;
  const card = d.cards[order[i]];
  const who = pl.names.length > 1 ? pl.names[i % pl.names.length] : null;
  return (
    <div className="gm-play">
      <How id={d.id} steps={["Read the card aloud, then answer or skip.", "Pass the phone clockwise after your turn."]} />
      {done ? (
        <FlipCard k="done" color={d.color}>
          <div className="gm-card-in center"><span className="gm-big">🎉</span><h2>Deck finished!</h2><p>{answered.length} cards answered. Shuffle and go again?</p>
            <button className="btn btn-ink" onClick={() => { start(); burst(innerWidth / 2, innerHeight / 2); }}>Shuffle again</button></div>
        </FlipCard>
      ) : (
        <FlipCard k={order[i]} dir={dir} color={d.color}>
          <div className="gm-card-in">
            <div className="gm-card-top"><span><i className="kdot" style={{ background: d.kinds[card.k]?.dot }} /> {d.kinds[card.k]?.label}</span><span>{String(i + 1).padStart(2, "0")}</span></div>
            {who && <span className="gm-who">{who}&apos;s turn</span>}
            <h2 className="gm-q">{card.q}</h2>
            <span className="gm-foot serif">{card.note ?? `${CONFIG.brand} · ${d.name}`}</span>
          </div>
        </FlipCard>
      )}
      {!done && <>
        <button className="btn btn-sun btn-block gm-next" onClick={(e) => { go(1, true); if ((i + 1) % 8 === 0) burstFrom(e.currentTarget, ["✨", "🎉"], 8); }}>Next card →</button>
        <div className="gm-row">
          <button className="btn btn-white btn-sm" disabled={i === 0} onClick={() => go(-1)} aria-label="Previous card">‹ Back</button>
          <button className="btn btn-white btn-sm" onClick={() => go(1)}>⏭ Skip</button>
        </div>
      </>}
      <div className="gm-row small">
        <span className="tag">{Math.max(0, order.length - i)} cards left</span>
        <button className="pill" onClick={start}>🔀 Shuffle</button>
        <button className="pill" onClick={() => setPlaying(false)}>⚙︎ Setup</button>
      </div>
    </div>
  );
}

/* ---------------- party games ---------------- */
function PartyGame({ p }: { p: Party }) {
  const pl = usePlayers();
  const [go, setGo] = useGameState("engine.PartyGame.go", false);
  const [roster, setRoster] = useGameState<string[]>("engine.PartyGame.roster", []);
  const needs = !["heads-up", "emoji-charades", "would-you-rather", "antakshari", "hot-seat", "taboo", "dumb-charades", "trivia"].includes(p.id);
  const ok = !needs || (new Set(pl.names.map(n => n.toLowerCase())).size === pl.names.length && pl.names.length >= p.min && (!p.max || pl.names.length <= p.max));
  const Engine = ENGINES[p.id];
  const playing = go && (!needs || roster.length >= p.min);
  useGameExitGuard(playing);
  if (playing) return (
    <div className="gm-play">
      <div className="gm-mini-head"><span className="party-ic sm" style={{ background: p.color, color: p.color === "#16122B" ? "#fff" : undefined }}>{p.icon}</span><b>{p.name}</b>
        <button className="pill" onClick={() => { if (window.confirm("End this round and return to setup? Scores and turns will reset.")) { clearGameRound(p.id); setGo(false); } }}>⚙︎ Setup</button></div>
      <How id={p.id} steps={p.how} />
      <Engine names={roster} p={p} />
    </div>
  );
  return (
    <>
      <Head eyebrow={`Party mode · ${p.players}`} title={p.name} line={p.line} />
      <div className="panel gm-setup">
        {needs ? <><h3>Who&apos;s playing?</h3><Players pl={pl} min={p.min} max={p.max} /></> : <p className="muted" style={{ marginBottom: 4 }}>No setup needed. Gather round.</p>}
        <button className="btn btn-sun btn-block" style={{ marginTop: 18 }} disabled={!ok} onClick={() => { setRoster([...pl.names]); setGo(true); buzz(); noteGamePlayed(p.id); recordGamePlay(p.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>▶ Start</button>
      </div>
      <How id={p.id} steps={p.how} />
    </>
  );
}

type EP = { names: string[]; p: Party };

/** Pass-the-phone secret reveal used by Undercover, Mafia and Secret Vote. */
function PassReveal({ names, secret, onDone, cta = "Got it, hide" }: { names: string[]; secret: (n: string, i: number) => React.ReactNode; onDone: () => void; cta?: string }) {
  const [i, setI] = useGameState("engine.PassReveal.i", 0); const [shown, setShown] = useState(false);
  const end = useRef(onDone); end.current = onDone;
  useEffect(() => { if (i >= names.length) { setI(0); end.current(); } }, [i, names.length]);
  useEffect(() => { const hide = () => { if (document.hidden) setShown(false); }; document.addEventListener("visibilitychange", hide); return () => document.removeEventListener("visibilitychange", hide); }, []);
  if (i >= names.length) return null;
  return (
    <div className="gm-stage"><div className="gm-card">
      {shown ? (
        <div className="gm-card-in center"><span className="eyebrow">{names[i]}, only you</span>{secret(names[i], i)}
          <button className="btn btn-ink" onClick={() => { setShown(false); setI(i + 1); buzz(); }}>{cta}</button></div>
      ) : (
        <div className="gm-card-in center dark"><span className="gm-big">🤫</span><h2>Pass to <span className="serif">{names[i]}</span></h2><p>Nobody else look.</p>
          <button className="btn btn-sun" onClick={() => { setShown(true); buzz(30); }}>I&apos;m {names[i]}, show me</button></div>
      )}
    </div></div>
  );
}

function Undercover({ names }: EP) {
  const [round, setRound] = useGameState("engine.Undercover.round", 0);
  const makeDeal = () => { const [a, b] = shuffle(pick(UNDERCOVER_PAIRS)); return { civ: a, und: b, who: pick(names) }; };
  const [deal, setDeal] = useGameState("engine.Undercover.deal", makeDeal); // eslint-disable-line react-hooks/exhaustive-deps
  const [stage, setStage] = useGameState<"deal" | "play" | "end">("engine.Undercover.stage", "deal");
  const [out, setOut] = useGameState<string[]>("engine.Undercover.out", []);
  const [msg, setMsg] = useGameState("engine.Undercover.msg", "");
  const alive = names.filter((n) => !out.includes(n));
  const restart = () => { setDeal(makeDeal()); setRound((r) => r + 1); setStage("deal"); setOut([]); setMsg(""); };
  const vote = (n: string, el: Element) => {
    const nextOut = [...out, n]; setOut(nextOut);
    if (n === deal.who) { setMsg(`${n} was the undercover! Town wins 🎉`); setStage("end"); burstFrom(el, ["🎉", "🕵️", "✨"]); return; }
    const left = names.length - nextOut.length;
    if (left <= 3) { setMsg(`${deal.who} survived to the last three. Undercover wins 🕵️`); setStage("end"); return; }
    setMsg(`${n} was not the undercover. Keep going…`); buzz(60);
  };
  if (stage === "deal") return <PassReveal key={round} names={names} onDone={() => setStage("play")} secret={(n) => <h2 className="gm-word">{n === deal.who ? deal.und : deal.civ}</h2>} />;
  return (
    <div className="panel gm-panel">
      {stage === "end" ? <>
        <h2>{msg}</h2><p className="muted">Words were <b>{deal.civ}</b> and <b>{deal.und}</b> (undercover).</p>
        <button className="btn btn-sun btn-block" onClick={restart}>New round</button>
      </> : <>
        <h3>Everyone says one word about their word.</h3>
        <p className="muted">Start with <b>{alive[(round + out.length) % alive.length]}</b>, go clockwise. Then vote.</p>
        {msg && <p className="notice">{msg}</p>}
        <div className="gm-vote">{alive.map((n) => <button key={n} className="pill" onClick={(e) => vote(n, e.currentTarget)}>Vote out {n}</button>)}</div>
      </>}
    </div>
  );
}

function Mafia({ names }: EP) {
  const [round, setRound] = useGameState("engine.Mafia.round", 0);
  const makeRoles = () => {
    const n = names.length, m = Math.max(1, Math.floor(n / 4));
    const list = [...Array(m).fill("Mafia"), "Doctor", ...(n >= 6 ? ["Detective"] : [])];
    while (list.length < n) list.push("Villager");
    return Object.fromEntries(shuffle(names).map((x, i) => [x, list[i]])) as Record<string, string>;
  };
  const [roles, setRoles] = useGameState("engine.Mafia.roles", makeRoles);
  const [stage, setStage] = useGameState<"deal" | "script">("engine.Mafia.stage", "deal");
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { const hide = () => { if (document.hidden) setShowAll(false); }; document.addEventListener("visibilitychange", hide); return () => document.removeEventListener("visibilitychange", hide); }, []);
  const ICON: Record<string, string> = { Mafia: "🔪", Doctor: "🩺", Detective: "🔎", Villager: "🏡" };
  const LINE: Record<string, string> = { Mafia: "Pick someone each night. Don't get caught.", Doctor: "Save one person each night (yourself too).", Detective: "Ask the narrator about one person each night.", Villager: "Find the mafia by day. Trust nobody." };
  if (stage === "deal") return <PassReveal key={round} names={names} onDone={() => setStage("script")} secret={(n) => <><span className="gm-big">{ICON[roles[n]]}</span><h2 className="gm-word">{roles[n]}</h2><p>{LINE[roles[n]]}</p></>} />;
  return (
    <div className="panel gm-panel">
      <h3>Narrator script 🎙️</h3>
      <ol className="gm-script">
        <li>&ldquo;Night falls over the city. Everyone, close your eyes.&rdquo;</li>
        <li>&ldquo;Mafia, open your eyes and silently pick someone.&rdquo; <small>(wait)</small> &ldquo;Mafia, close your eyes.&rdquo;</li>
        <li>&ldquo;Doctor, open your eyes. Who do you save?&rdquo; <small>(wait)</small> &ldquo;Close.&rdquo;</li>
        {names.length >= 6 && <li>&ldquo;Detective, open your eyes. Point at someone.&rdquo; <small>(thumbs up if mafia)</small></li>}
        <li>&ldquo;Morning! Everyone open your eyes.&rdquo; Announce who was picked (unless saved).</li>
        <li>Discuss for 2 minutes, then vote someone out. Repeat until one side wins.</li>
      </ol>
      <button className="btn btn-white btn-block" onClick={() => setShowAll((s) => !s)}>{showAll ? "Hide roles" : "Narrator only: show all roles"}</button>
      {showAll && <div className="gm-roles">{names.map((n) => <span key={n} className="tag">{ICON[roles[n]]} {n}: {roles[n]}</span>)}</div>}
      <button className="btn btn-sun btn-block" style={{ marginTop: 10 }} onClick={() => { setRoles(makeRoles()); setRound((r) => r + 1); setStage("deal"); setShowAll(false); }}>Deal new roles</button>
    </div>
  );
}

function HeadsUp() {
  const [cat, setCat] = useGameState<string | null>("engine.HeadsUp.cat", null);
  const [words, setWords] = useGameState<string[]>("engine.HeadsUp.words", []); const [i, setI] = useGameState("engine.HeadsUp.i", 0);
  const [score, setScore] = useGameState<{ w: string; ok: boolean }[]>("engine.HeadsUp.score", []);
  const [count, setCount] = useGameState("engine.HeadsUp.count", 0);
  const t = useTimer();
  const begin = (c: string) => { setCat(c); setWords(shuffle(HEADS_UP[c])); setI(0); setScore([]); setCount(3); };
  useEffect(() => { if (count <= 0) return; const k = setTimeout(() => { setCount((c) => c - 1); if (count === 1) t.start(60); }, 800); return () => clearTimeout(k); }, [count]); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = (ok: boolean, el: Element) => { if (t.expired() || !t.run || i >= words.length) return; setScore((s) => [...s, { w: words[i], ok }]); setI((x) => x + 1); if (i + 1 >= words.length) t.stop(); buzz(ok ? 30 : 80); if (ok) burstFrom(el, ["✅", "✨"], 6); };
  if (!cat) return <div className="gm-cats">{Object.keys(HEADS_UP).map((c) => <button key={c} className="btn btn-white btn-block" onClick={() => begin(c)}>{c}</button>)}</div>;
  if (count > 0) return <FlipCard k={`c${count}`} color="#25302A"><div className="gm-card-in center dark"><p>Phone on your forehead!</p><span className="gm-count">{count}</span></div></FlipCard>;
  const over = !t.run || i >= words.length;
  if (over) return (
    <div className="panel gm-panel"><h2>{score.filter((s) => s.ok).length} correct 🎉</h2>
      <div className="gm-roles">{score.map((s, n) => <span key={n} className="tag" style={{ background: s.ok ? "#C9F5E4" : "#FFE3EC" }}>{s.ok ? "✓" : "✕"} {s.w}</span>)}</div>
      <button className="btn btn-sun btn-block" onClick={() => begin(cat)}>Next player</button>
      <button className="btn btn-white btn-block" style={{ marginTop: 8 }} onClick={() => { t.stop(); setCat(null); }}>Change category</button></div>
  );
  return (
    <>
      <Ring left={t.left} total={60} />
      <FlipCard k={i} color="#C9F5E4"><div className="gm-card-in center"><span className="eyebrow">{cat}</span><h2 className="gm-word">{words[i]}</h2></div></FlipCard>
      <div className="gm-row"><button className="btn btn-white" onClick={(e) => mark(false, e.currentTarget)}>⏭ Pass</button><button className="btn btn-sun" onClick={(e) => mark(true, e.currentTarget)}>✅ Got it</button></div>
    </>
  );
}

function HotSeat() {
  const [qs] = useGameState("engine.HotSeat.qs", () => shuffle(HOT_SEAT));
  const [i, setI] = useGameState("engine.HotSeat.i", 0);
  const [played, setPlayed] = useGameState("engine.HotSeat.played", false);
  const t = useTimer(() => setPlayed(true));
  const start = () => { setPlayed(false); t.start(60); buzz(); };
  return <>
    {t.run ? <Ring left={t.left} total={60} /> : <button className="btn btn-pink btn-block" onClick={start}>{played ? "Next person · start 60 seconds" : "🔥 Start 60 seconds"}</button>}
    <FlipCard k={i} color="#F3D9CB"><div className="gm-card-in center"><span className="eyebrow">Hot seat · question {i + 1}</span>
      {t.run ? <h2 className="gm-q">{qs[i % qs.length]}</h2> : <h2>{played ? "Time! Pass to the next person." : "Ready for the hot seat?"}</h2>}</div></FlipCard>
    <button className="btn btn-sun btn-block gm-next" disabled={!t.run} onClick={() => { if (!t.expired() && t.run) { setI(i + 1); buzz(); } }}>Next question →</button>
  </>;
}

function WouldYouRather() {
  const [qs] = useGameState("engine.WouldYouRather.qs", () => shuffle(WYR)); const [i, setI] = useGameState("engine.WouldYouRather.i", 0);
  const [a, b] = qs[i % qs.length];
  return (
    <>
      <FlipCard k={i} color="#DDEBB8">
        <div className="gm-card-in center"><span className="eyebrow">Would you rather…</span>
          <div className="wyr"><motion.b whileTap={{ scale: 0.94 }}>{a}</motion.b><span className="serif">or</span><motion.b whileTap={{ scale: 0.94 }}>{b}</motion.b></div>
          <small className="muted">On 3, point left or right. Smaller side defends.</small></div>
      </FlipCard>
      <button className="btn btn-sun btn-block gm-next" onClick={() => { setI(i + 1); buzz(); }}>Next →</button>
    </>
  );
}

function EmojiCharades() {
  const [qs] = useGameState("engine.EmojiCharades.qs", () => shuffle(EMOJI_CLUES)); const [i, setI] = useGameState("engine.EmojiCharades.i", 0); const [show, setShow] = useGameState("engine.EmojiCharades.show", false);
  const [e, ans] = qs[i % qs.length];
  return (
    <>
      <FlipCard k={i} color="#FFD7B0">
        <div className="gm-card-in center"><span className="eyebrow">Film or song</span><span className="gm-emoji">{e}</span>
          <AnimatePresence>{show && <motion.h2 initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{ans}</motion.h2>}</AnimatePresence></div>
      </FlipCard>
      {show ? <button className="btn btn-sun btn-block gm-next" onClick={() => { setI(i + 1); setShow(false); buzz(); }}>Next →</button>
        : <button className="btn btn-ink btn-block gm-next" onClick={() => setShow(true)}>Reveal answer</button>}
    </>
  );
}

function TwoTruths({ names }: EP) {
  const [order] = useGameState("engine.TwoTruths.order", () => shuffle(names)); const [i, setI] = useGameState("engine.TwoTruths.i", 0);
  const t = useTimer();
  const who = order[i % order.length];
  return (
    <>
      <FlipCard k={i} color="#C9E4EC"><div className="gm-card-in center"><span className="eyebrow">Round {Math.floor(i / order.length) + 1}</span><h2>{who}</h2><p>Two truths and one lie. Go!</p>
        {t.run || t.left > 0 ? <Ring left={t.left} total={30} /> : <button className="btn btn-white btn-sm" onClick={() => t.start(30)}>Start 30s to vote</button>}</div></FlipCard>
      <button className="btn btn-sun btn-block gm-next" onClick={() => { setI(i + 1); t.stop(); buzz(); }}>Next player →</button>
    </>
  );
}

function SecretVote({ names }: EP) {
  const [qs] = useGameState("engine.SecretVote.qs", () => shuffle(VOTE_Q)); const [qi, setQi] = useGameState("engine.SecretVote.qi", 0);
  const [votes, setVotes] = useGameState<string[]>("engine.SecretVote.votes", []); const [stage, setStage] = useGameState<"vote" | "show">("engine.SecretVote.stage", "vote");
  const [shown, setShown] = useState(false);
  useEffect(() => { const hide = () => { if (document.hidden) setShown(false); }; document.addEventListener("visibilitychange", hide); return () => document.removeEventListener("visibilitychange", hide); }, []);
  const voter = names[votes.length];
  const next = () => { setQi(qi + 1); setVotes([]); setStage("vote"); setShown(false); };
  if (stage === "show") {
    const tally = names.map((n) => [n, votes.filter((v) => v === n).length] as const).sort((a, b) => b[1] - a[1]);
    return (
      <div className="panel gm-panel"><span className="eyebrow">{qs[qi % qs.length]}</span>
        <div className="gm-bars">{tally.map(([n, v], k) => (
          <div key={n} className="gm-bar"><span>{v > 0 && v === tally[0][1] ? "👑 " : ""}{n}</span>
            <motion.i initial={{ width: 0 }} animate={{ width: `${(v / names.length) * 100}%` }} transition={{ delay: 0.15 * k, type: "spring", stiffness: 120 }} /><b>{v}</b></div>
        ))}</div>
        <button className="btn btn-sun btn-block" onClick={next}>Next question</button></div>
    );
  }
  return (
    <div className="gm-stage"><div className="gm-card">
      {!shown ? (
        <div className="gm-card-in center dark"><span className="gm-big">🗳️</span><h2>Pass to <span className="serif">{voter}</span></h2>
          <button className="btn btn-sun" onClick={() => setShown(true)}>I&apos;m {voter}, let me vote</button></div>
      ) : (
        <div className="gm-card-in center"><span className="eyebrow">{voter} votes · secret</span><h2 className="gm-q">{qs[qi % qs.length]}</h2>
          <div className="gm-vote">{names.map((n) => <button key={n} className="pill" onClick={() => {
            const v = [...votes, n]; setVotes(v); setShown(false); buzz(); if (v.length >= names.length) { setStage("show"); burst(innerWidth / 2, innerHeight / 3, ["🗳️", "👑", "✨"]); }
          }}>{n}</button>)}</div></div>
      )}
    </div></div>
  );
}

function Spin({ names }: EP) {
  const [rot, setRot] = useGameState("engine.Spin.rot", 0); const [who, setWho] = useGameState<number | null>("engine.Spin.who", null); const [task, setTask] = useGameState("engine.Spin.task", "");
  const [spinning, setSpinning] = useState(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  const n = names.length, step = 360 / n;
  const spin = () => {
    if (spinning) return;
    const target = Math.floor(Math.random() * n);
    const base = rot - (rot % 360) + 360 * 5;
    setRot(base + target * step); setSpinning(true); setWho(null); buzz();
    pending.current = setTimeout(() => { setWho(target); setTask(pick(SPIN_TASKS)); setSpinning(false); buzz(60); }, 2600);
  };
  return (
    <>
      <div className="spin-table">
        {names.map((x, k) => { const a = (k * step - 90) * Math.PI / 180; return (
          <span key={x} className={`spin-name ${who === k ? "on" : ""}`} style={{ left: `${50 + 42 * Math.cos(a)}%`, top: `${50 + 42 * Math.sin(a)}%` }}>{x}</span>); })}
        <motion.button className="bottle" aria-label="Spin the bottle" onClick={spin} animate={{ rotate: rot }} transition={{ duration: 2.5, ease: [0.15, 0.7, 0.2, 1] }}>🍾</motion.button>
      </div>
      <AnimatePresence mode="wait">
        {who !== null ? (
          <motion.div key={task} className="panel gm-panel" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
            <span className="eyebrow">{names[who]}!</span><h3 style={{ margin: "6px 0 12px" }}>{task}</h3>
            <button className="btn btn-sun btn-block" onClick={spin}>Spin again</button></motion.div>
        ) : <button key="s" className="btn btn-sun btn-block" onClick={spin} disabled={spinning}>{spinning ? "Spinning…" : "Tap the bottle or here to spin"}</button>}
      </AnimatePresence>
    </>
  );
}

function SpeedFriending({ names }: EP) {
  // Circle method: everyone meets everyone once.
  const rounds = useMemo(() => {
    const list = names.length % 2 ? [...names, "☕ break"] : [...names];
    const m = list.length, out: [string, string][][] = [];
    for (let r = 0; r < m - 1; r++) {
      const pairs: [string, string][] = [];
      for (let k = 0; k < m / 2; k++) pairs.push([list[k], list[m - 1 - k]]);
      out.push(pairs); list.splice(1, 0, list.pop()!);
    }
    return out;
  }, [names]);
  const [r, setR] = useGameState("engine.SpeedFriending.r", 0);
  const t = useTimer();
  const done = r >= rounds.length;
  if (done) return <div className="panel gm-panel"><h2>Everyone has met everyone 🎉</h2><button className="btn btn-sun btn-block" onClick={() => setR(0)}>Start over</button></div>;
  return (
    <>
      <div className="gm-row small"><span className="tag">Round {r + 1} of {rounds.length}</span></div>
      {t.run || t.left > 0 ? <Ring left={t.left} total={120} /> : <button className="btn btn-pink btn-block" onClick={() => t.start(120)}>⏱ Start 2 minutes</button>}
      <FlipCard k={r} color="#EFE3C8">
        <div className="gm-card-in center"><span className="eyebrow">Prompt</span><h2 className="gm-q">{SPEED_PROMPTS[r % SPEED_PROMPTS.length]}</h2>
          <div className="gm-pairs">{rounds[r].map(([a, b]) => <span key={a + b} className="tag">{a} ↔ {b}</span>)}</div></div>
      </FlipCard>
      <button className="btn btn-sun btn-block gm-next" onClick={() => { setR(r + 1); t.stop(); buzz(); }}>Next round →</button>
    </>
  );
}

function Antakshari() {
  const [letter, setLetter] = useGameState("engine.Antakshari.letter", () => pick(ANTAKSHARI_LETTERS));
  const [team, setTeam] = useGameState("engine.Antakshari.team", 0);
  const [score, setScore] = useGameState("engine.Antakshari.score", [0, 0]);
  const [nextLetter, setNextLetter] = useGameState("engine.Antakshari.nextLetter", "");
  const [played, setPlayed] = useGameState("engine.Antakshari.played", false);
  const t = useTimer();
  const next = (point: boolean) => {
    if (point && (t.expired() || !t.run || !nextLetter.trim())) return;
    if (!played) return;
    if (point) setScore(s => s.map((v, k) => k === team ? v + 1 : v));
    t.stop(); setTeam(1 - team); setLetter(point ? nextLetter.trim() : pick(ANTAKSHARI_LETTERS)); setNextLetter(""); setPlayed(false); buzz();
  };
  return <>
    <div className="gm-score">{["Team A", "Team B"].map((n, k) => <div key={n} className={k === team ? "on" : ""}><small>{n}</small><b>{score[k]}</b></div>)}</div>
    <FlipCard k={letter + team + score.join()} color="#F3D9CB"><div className="gm-card-in center"><span className="eyebrow">{team ? "Team B" : "Team A"}, sing a song starting with</span><span className="gm-letter">{letter}</span>
      {t.run ? <Ring left={t.left} total={30} /> : played ? <p role="status">Time! Tap Missed to pass to the other team.</p> : <button className="btn btn-white btn-sm" onClick={() => { setPlayed(true); t.start(30); }}>Start 30s</button>}
    </div></FlipCard>
    <label>Last sung letter for the next team<input className="gm-input" aria-label="Next starting letter" maxLength={4} value={nextLetter} onChange={e => setNextLetter(e.target.value.replace(/[^\p{L}\p{M}]/gu, "").toUpperCase())} placeholder="For example, M or S" /></label>
    <div className="gm-row"><button className="btn btn-white" disabled={!played} onClick={() => next(false)}>✕ Missed</button><button className="btn btn-sun" disabled={!t.run || !nextLetter.trim()} onClick={() => next(true)}>🎶 Sang it!</button></div>
  </>;
}

function StoryChain({ names }: EP) {
  const [lines, setLines] = useGameState("engine.StoryChain.lines", () => [pick(STORY_STARTS)]); const [v, setV] = useGameState("engine.StoryChain.v", ""); const [end, setEnd] = useGameState("engine.StoryChain.end", false);
  const turns = names.length * 2;
  const who = names[(lines.length - 1) % names.length];
  const add = useCallback(() => { if (!v.trim()) return; const l = [...lines, v.trim()]; setLines(l); setV(""); buzz(); if (l.length > turns) setEnd(true); }, [v, lines, turns]);
  if (end) return (
    <div className="panel gm-panel"><h3>The whole story 📜</h3><ol className="gm-script">{lines.map((l, k) => <motion.li key={k} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: k * 0.25 }}>{l}</motion.li>)}</ol>
      <button className="btn btn-sun btn-block" onClick={() => { setLines([pick(STORY_STARTS)]); setV(""); setEnd(false); }}>New story</button></div>
  );
  return (
    <FlipCard k={lines.length} color="#DDEBB8">
      <div className="gm-card-in"><span className="eyebrow">{who}&apos;s line · {lines.length}/{turns}</span>
        <p className="gm-last serif">&ldquo;…{lines[lines.length - 1]}&rdquo;</p>
        <textarea value={v} onChange={(e) => setV(e.target.value)} rows={3} maxLength={160} placeholder="Add the next line…" className="gm-input" />
        <div className="gm-row"><button className="btn btn-white btn-sm" onClick={() => setEnd(true)}>End story</button><button className="btn btn-ink btn-sm" onClick={add} disabled={!v.trim()}>Add &amp; pass →</button></div></div>
    </FlipCard>
  );
}

/** Shared by Taboo and Dumb Charades: two teams, a word, a timer, points. */
function TeamRound({ secs, order, render }: { secs: number; order: number[]; render: (i: number) => React.ReactNode }) {
  const [team, setTeam] = useGameState("engine.TeamRound.team", 0); const [score, setScore] = useGameState("engine.TeamRound.score", [0, 0]); const [i, setI] = useGameState("engine.TeamRound.i", () => order[0]); const [live, setLive] = useGameState("engine.TeamRound.live", false);
  const [played, setPlayed] = useGameState("engine.TeamRound.played", false);
  const [position, setPosition] = useGameState("engine.TeamRound.position", () => Math.max(0, order.indexOf(i)));
  const t = useTimer(() => { setLive(false); setPlayed(true); });
  const point = (ok: boolean, el?: Element) => { if (t.expired() || !t.run) return; if (ok) { setScore((s) => s.map((v, k) => (k === team ? v + 1 : v))); if (el) burstFrom(el, ["✅", "✨"], 6); } else buzz(120); setPosition(position + 1); setI(order[(position + 1) % order.length]); };
  return (
    <>
      <div className="gm-score">{["Team A", "Team B"].map((n, k) => <div key={n} className={k === team ? "on" : ""}><small>{n}</small><b>{score[k]}</b></div>)}</div>
      {live ? <Ring left={t.left} total={secs} /> : played ? (
        <button className="btn btn-sun btn-block" onClick={() => { setTeam(1 - team); setPlayed(false); buzz(); }}>Time! Switch to {team ? "Team A" : "Team B"} →</button>
      ) : (
        <button className="btn btn-pink btn-block" onClick={() => { setLive(true); t.start(secs); buzz(); }}>▶ {team ? "Team B" : "Team A"}: start {secs}s</button>
      )}
      <FlipCard k={live ? i : `wait-${team}-${played}`} color="#FFD7B0">{live ? render(i) : <div className="gm-card-in center dark"><span className="gm-big">🤫</span><h2>Only the actor looks!</h2><p>Hand the phone to someone from {team ? "Team B" : "Team A"}.</p></div>}</FlipCard>
      {live && <div className="gm-row"><button className="btn btn-white" onClick={() => point(false)}>⏭ Skip / buzz</button><button className="btn btn-sun" onClick={(e) => point(true, e.currentTarget)}>✅ Got it</button></div>}
    </>
  );
}

function Taboo() {
  const [order] = useGameState("engine.Taboo.order", () => shuffle(TABOO.map((_, k) => k)));
  return <TeamRound secs={60} order={order} render={(i) => (
    <div className="gm-card-in center"><span className="eyebrow">Describe</span><h2 className="gm-word">{TABOO[i][0]}</h2>
      <div className="taboo-no"><small>Don&apos;t say</small>{TABOO[i][1].map((w) => <s key={w}>{w}</s>)}</div></div>)} />;
}

function DumbCharades() {
  const [order] = useGameState("engine.DumbCharades.order", () => shuffle(CHARADES.map((_, k) => k)));
  return <TeamRound secs={90} order={order} render={(i) => {
    const words = CHARADES[i].split(" ").length;
    return <div className="gm-card-in center"><span className="eyebrow">Act out this film · {words} word{words > 1 ? "s" : ""}</span><h2 className="gm-word">{CHARADES[i]}</h2><p className="muted">No talking. Fingers for words. Tug your ear for &ldquo;sounds like&rdquo;.</p></div>;
  }} />;
}

/** Two teams, one question at a time; reveal, then give the point. First to 7. */
function Trivia() {
  const [order] = useGameState("engine.Trivia.order", () => shuffle(TRIVIA.map((_, k) => k))); const [n, setN] = useGameState("engine.Trivia.n", 0);
  const [score, setScore] = useGameState("engine.Trivia.score", [0, 0]); const [open, setOpen] = useGameState("engine.Trivia.open", false);
  const [q, a] = TRIVIA[order[n % order.length]];
  const win = score.findIndex((s) => s >= 7);
  const next = (team: number | null, el?: Element) => {
    if (team !== null) { setScore((s) => s.map((v, k) => (k === team ? v + 1 : v))); if (el) burstFrom(el, ["🧠", "✨"], 8); }
    setOpen(false); setN(n + 1); buzz();
  };
  if (win >= 0) return (
    <div className="panel gm-panel center"><span className="gm-big">🏆</span><h2>Team {win ? "B" : "A"} wins {score[win]}–{score[1 - win]}</h2>
      <button className="btn btn-sun btn-block" onClick={() => { setScore([0, 0]); setN(n + 1); }}>Play again</button><small>Is the score settled, or will the group chat decide?</small></div>
  );
  return (
    <>
      <div className="gm-score">{["Team A", "Team B"].map((t, k) => <div key={t}><small>{t}</small><b>{score[k]}</b></div>)}</div>
      <FlipCard k={`${n}-${open}`} color={open ? "#C9F5E4" : "#E2D9FF"}>
        <div className="gm-card-in center"><span className="eyebrow">Question {n + 1}</span><h2 className="gm-q">{q}</h2>
          {open ? <p className="gm-answer"><small>Answer</small><b>{a}</b></p> : <button className="btn btn-ink btn-sm" onClick={() => { setOpen(true); buzz(); }}>Reveal answer</button>}</div>
      </FlipCard>
      {open && <div className="gm-row three">
        <button className="btn btn-sun" onClick={(e) => next(0, e.currentTarget)}>Team A ✓</button>
        <button className="btn btn-white" onClick={() => next(null)}>Nobody</button>
        <button className="btn btn-sun" onClick={(e) => next(1, e.currentTarget)}>Team B ✓</button>
      </div>}
    </>
  );
}

/** Say a word that starts with the last letter of the one before. 10 seconds, no repeats, last one standing wins. */
function WordChain({ names }: EP) {
  const [theme, setTheme] = useGameState<string | null>("engine.WordChain.theme", null);
  const [alive, setAlive] = useGameState<string[]>("engine.WordChain.alive", names); const [turn, setTurn] = useGameState("engine.WordChain.turn", 0);
  const [words, setWords] = useGameState<string[]>("engine.WordChain.words", []); const [v, setV] = useGameState("engine.WordChain.v", ""); const [err, setErr] = useGameState("engine.WordChain.err", "");
  const out = useRef<() => void>(() => {});
  const t = useTimer(() => out.current());
  const who = alive[turn % Math.max(1, alive.length)];
  const need = words.length ? words[words.length - 1].slice(-1).toUpperCase() : null;
  const knock = (why: string) => {
    if (alive.length <= 1) return;
    const rest = alive.filter((x) => x !== who); setErr(`${who} is out: ${why}`); buzz(200);
    setAlive(rest); setTurn((k) => (rest.length ? k % rest.length : 0)); setV("");
    if (rest.length > 1) t.start(10);
  };
  out.current = () => knock("time's up");
  const submit = () => {
    if (t.expired()) return;
    const w = v.trim().toLowerCase().replace(/\s+/g, " ");
    if (!/^[a-z]+(?:[ -][a-z]+)*$/.test(w)) return setErr("Use English letters, with spaces or hyphens between words.");
    if (need && w[0].toUpperCase() !== need) return setErr(`It has to start with ${need}`);
    if (words.includes(w)) return knock(`"${w}" was already said`);
    setWords([...words, w]); setV(""); setErr(""); setTurn((k) => (k + 1) % alive.length); buzz(); t.start(10);
  };
  if (!theme) return (
    <div className="panel gm-panel"><h3>Pick a theme</h3>
      <div className="gm-themes">{WORD_THEMES.map(([k, l]) => <button key={k} className="pill" onClick={() => { setTheme(k); t.start(10); }}>{l}</button>)}</div></div>
  );
  if (alive.length <= 1) return (
    <div className="panel gm-panel center"><span className="gm-big">🔗</span><h2>{alive[0] ?? "Nobody"} wins!</h2><p className="muted">{words.length} words in the chain.</p>
      <button className="btn btn-sun btn-block" onClick={() => { setAlive(names); setWords([]); setTurn(0); setErr(""); setTheme(null); t.stop(); }}>Play again</button><small>Is the score settled, or will the group chat decide?</small></div>
  );
  return (
    <>
      <FlipCard k={`${words.length}-${alive.length}`} color="#C9F5E4">
        <div className="gm-card-in center"><span className="eyebrow">{who}&apos;s turn · {WORD_THEMES.find(([k]) => k === theme)?.[1]}</span>
          {need ? <><small className="muted">Starts with</small><span className="gm-letter">{need}</span></> : <h2>Any word to start</h2>}
          <Ring left={t.left} total={10} />
          <form className="gm-chain" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <input className="gm-input" value={v} onChange={(e) => setV(e.target.value)} placeholder="Type the word you said" autoFocus aria-label="Your word" autoCapitalize="none" />
            <button className="btn btn-ink btn-sm" type="submit">Next →</button>
          </form>
          {err && <p className="gm-err" role="status">{err}</p>}
        </div>
      </FlipCard>
      {words.length > 0 && <p className="gm-trail">{words.slice(-6).join(" → ")}</p>}
      <p className="muted center" style={{ fontSize: 13 }}>Still in: {alive.join(", ")}</p>
    </>
  );
}

/* ---------------- Secret Santa ---------------- */
type SantaSave = { names: string[]; to: number[]; seen: boolean[]; budget: string; theme: string };
const SANTA_KEY = "mt-santa";

/** Random draw where nobody gets themselves: reshuffle until no one lands on their own spot (about 3 tries on average). */
function santaDraw(n: number) {
  const idx = Array.from({ length: n }, (_, k) => k);
  if (n < 2) return idx;
  for (;;) { const to = shuffle(idx); if (to.every((t, k) => t !== k)) return to; }
}

/** A saved draw is used only if it still matches these names and is a valid draw (nobody on themselves). */
function santaOk(s: SantaSave | null, names: string[]): s is SantaSave {
  const n = names.length;
  if (!s || !Array.isArray(s.names) || !Array.isArray(s.to) || !Array.isArray(s.seen)) return false;
  if (s.names.length !== n || !s.names.every((x, k) => x === names[k])) return false;
  if (s.to.length !== n || s.seen.length !== n || !s.seen.every((v) => typeof v === "boolean")) return false;
  return new Set(s.to).size === n && s.to.every((t, k) => Number.isInteger(t) && t >= 0 && t < n && t !== k);
}

/** Second click of a double tap lands on whatever button just appeared, so ignore it. */
const noDoubleTap = (e: React.MouseEvent) => { if (e.detail > 1 && (e.target as Element).closest("button")) { e.stopPropagation(); e.preventDefault(); } };

/** One phone, everyone draws a name. Each person peeks in private; the draw survives a refresh on this phone. */
function SecretSanta({ names }: EP) {
  const [d, setD] = useState<SantaSave | null>(null); const [loaded, setLoaded] = useState(false);
  const [budget, setBudget] = useState(""); const [theme, setTheme] = useState("");
  const [open, setOpen] = useState<number | null>(null); const [shown, setShown] = useState(false); const [sure, setSure] = useState(false);
  useEffect(() => {
    const s = store.get<SantaSave | null>(SANTA_KEY, null);
    if (s && typeof s === "object") { setBudget(typeof s.budget === "string" ? s.budget : ""); setTheme(typeof s.theme === "string" ? s.theme : ""); }
    if (santaOk(s, names)) setD(s);
    setLoaded(true);
  }, [names]);
  // Safari can bring a page back from its cache: never come back with a name on screen.
  useEffect(() => { const off = () => { setShown(false); setOpen(null); }; addEventListener("pagehide", off); document.addEventListener("visibilitychange", off); return () => { removeEventListener("pagehide", off); document.removeEventListener("visibilitychange", off); }; }, []);
  const save = (x: SantaSave | null) => { setD(x); store.set(SANTA_KEY, x ?? { names: [], to: [], seen: [], budget, theme }); };
  const draw = (el: Element) => { save({ names, to: santaDraw(names.length), seen: names.map(() => false), budget: budget.trim(), theme: theme.trim() }); setSure(false); burstFrom(el, ["🎁", "✨", "🎄"], 10); buzz(); };
  const hide = () => { if (d && open !== null) save({ ...d, seen: d.seen.map((v, k) => v || k === open) }); setShown(false); setOpen(null); buzz(); };
  if (!loaded) return null;

  if (!d) return (
    <div className="panel gm-panel" onClickCapture={noDoubleTap}>
      <h3>Budget <small className="muted">(optional)</small></h3>
      <input className="gm-input" value={budget} onChange={(e) => setBudget(e.target.value)} maxLength={24} placeholder="For example ₹500" aria-label="Gift budget" />
      <h3>Gift theme <small className="muted">(optional)</small></h3>
      <div className="gm-themes">{SANTA_THEMES.map((t) => <button key={t} type="button" className={`pill ${theme === t ? "on" : ""}`} onClick={() => setTheme(theme === t ? "" : t)}>{t}</button>)}</div>
      <input className="gm-input" value={theme} onChange={(e) => setTheme(e.target.value)} maxLength={40} placeholder="Or type your own theme" aria-label="Gift theme" />
      <button className="btn btn-sun btn-block gm-next" onClick={(e) => draw(e.currentTarget)}>🎁 Draw names for {names.length}</button>
      <p className="fine">Nobody can draw their own name. The draw stays on this phone only.</p>
    </div>
  );

  const left = d.seen.filter((v) => !v).length;
  if (open !== null) {
    const me = d.names[open];
    // Plain card with no exit animation, so the name is gone the moment Hide is tapped.
    return (
      <div className="gm-stage ss-card" onClickCapture={noDoubleTap}>
        <motion.div key={`${open}-${shown}`} className="gm-card" style={{ ["--cc" as string]: shown ? "#F3D9CB" : "#25302A" }}
          initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }}>
          {shown ? (
            <div className="gm-card-in center ss-reveal"><span className="eyebrow">{me}, only you</span><p>You are the Secret Santa for</p>
              <h2 className="gm-word">{d.names[d.to[open]]}</h2>
              {(d.budget || d.theme) && <div className="ss-rules">{d.budget && <span className="tag">💰 Budget: {d.budget}</span>}{d.theme && <span className="tag">🎨 Theme: {d.theme}</span>}</div>}
              <button className="btn btn-ink" onClick={hide}>Got it, hide</button></div>
          ) : d.seen[open] ? (
            <div className="gm-card-in center dark"><span className="gm-big">👀</span><h2>{me} already looked</h2><p>Only {me} should look again. Everyone else, look away.</p>
              <div className="gm-row"><button className="btn btn-white" onClick={() => setOpen(null)}>‹ Back</button><button className="btn btn-sun" onClick={() => { setShown(true); buzz(30); }}>I&apos;m {me}, show again</button></div></div>
          ) : (
            <div className="gm-card-in center dark"><span className="gm-big">🤫</span><h2>Pass to <span className="serif">{me}</span></h2><p>Nobody else look.</p>
              <div className="gm-row"><button className="btn btn-white" onClick={() => setOpen(null)}>‹ Back</button><button className="btn btn-sun" onClick={() => { setShown(true); buzz(30); }}>I&apos;m {me}, show me</button></div></div>
          )}
        </motion.div>
      </div>
    );
  }
  return (
    <div className="panel gm-panel" onClickCapture={noDoubleTap}>
      <h3>{left ? "Tap your name to see who you gift" : "Everyone knows their person 🎉"}</h3>
      <p className="muted">{left ? `${d.names.length - left} of ${d.names.length} have looked. Pass the phone on.` : "Keep it secret till gift day."}</p>
      {(d.budget || d.theme) && <div className="ss-rules">{d.budget && <span className="tag">💰 {d.budget}</span>}{d.theme && <span className="tag">🎨 {d.theme}</span>}</div>}
      <div className="ss-names">{d.names.map((n, k) => (
        <button key={n} type="button" className={`ss-name ${d.seen[k] ? "seen" : ""}`} onClick={() => { setOpen(k); setShown(false); setSure(false); buzz(); }}>
          <span>{n}</span><small>{d.seen[k] ? "✓ looked" : "tap to look"}</small></button>
      ))}</div>
      {sure ? (
        <div className="gm-row"><button className="btn btn-white" onClick={() => setSure(false)}>Keep this draw</button><button className="btn btn-pink" onClick={() => { save(null); setSure(false); }}>Yes, new draw</button></div>
      ) : <button className="btn btn-white btn-block" onClick={() => setSure(true)}>🔀 New draw</button>}
      {sure && <p className="fine">A new draw means everyone has to look again.</p>}
    </div>
  );
}

const ENGINES: Record<string, (p: EP) => React.ReactNode> = {
  trivia: Trivia, "word-chain": WordChain, "secret-santa": SecretSanta,
  taboo: Taboo, "dumb-charades": DumbCharades,
  "speed-friending": SpeedFriending, undercover: Undercover, mafia: Mafia, "heads-up": HeadsUp, "hot-seat": HotSeat,
  "would-you-rather": WouldYouRather, "emoji-charades": EmojiCharades, "two-truths": TwoTruths, "secret-vote": SecretVote,
  spin: Spin, antakshari: Antakshari, "story-chain": StoryChain,
};
