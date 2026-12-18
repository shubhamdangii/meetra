"use client";
import { gaEvent } from "@/lib/ga4";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { ExtraGame } from "@/lib/extra-games";
import { sketchGuess, sketchTopics } from "@/lib/sketch-matcher";
import { GameSession, useGameState } from "@/lib/game-session";
import { useGameExitGuard } from "./useGameExitGuard";

const range = (n: number) => Array.from({length:n},(_,i)=>i);
function shuffle<T>(items: readonly T[]) {
  const result = [...items];
  for (let i=result.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

export function ExtraGamePage({game}:{game:ExtraGame}) {
  return <GameSession id={game.id}><ExtraGameContent game={game} /></GameSession>;
}

function ExtraGameContent({ game }: { game: ExtraGame }) {
  const [playing, setPlaying] = useGameState("opened", false);
  useGameExitGuard(playing);
  const image=(process.env.NEXT_PUBLIC_BASE_PATH ?? "")+`/images/games/thumbnails/${game.id}-540.webp`;
  const compactSpotHeader = playing && game.id === "spot-the-switch";
  return <div className="wrap game-wrap mg-native-game">
    <Link className="btn btn-white btn-sm back-btn" href="/games/">‹ All games</Link>
    <section className={`mg-native-header${compactSpotHeader ? " mg-spot-active" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={image} width={540} height={360} />
      <div className="gm-head">
        <span className="eyebrow">{game.players}</span><h1>{game.name}</h1><p>{game.line}</p>
        {game.id === "housie" && <>
          <p>Free to play. Use digital tickets in an online room, or bring paper tickets and use the number caller.</p>
          <Link className="btn btn-sun" href="/play/?game=housie">Play online with friends</Link>
        </>}
        {!playing && <p className="fine">{game.id === "housie" ? "Give each player a ticket and call numbers one at a time." : game.id === "spot-the-switch" ? "Compare both boards and tap the differences before time runs out." : game.id === "memory-match" ? "Flip two cards at a time to find matching pairs." : game.id === "word-scramble" ? "Use the clue to rearrange the letters." : "Take turns drawing the prompt and guess the sketch."} Your round stays in this tab through a refresh when storage is available.</p>}
        {!playing && <button className="btn btn-ink" type="button" onClick={()=>{setPlaying(true);gaEvent("game_start");}}>
          {game.id==="housie" ? "Open paper-ticket caller" : "Play now"}
        </button>}
      </div>
    </section>
    {playing && <section className={`panel og-panel${game.id === "spot-the-switch" ? " mg-spot-panel" : ""}`} aria-label={`${game.name} game`}>
      {game.id === "housie" && <PaperCaller />}
      {game.id === "spot-the-switch" && <SpotSwitch />}
      {game.id === "memory-match" && <MemoryMatch />}
      {game.id === "word-scramble" && <WordScramble />}
      {game.id === "sketch-bot" && <SketchBot />}
    </section>}
  </div>;
}

function PaperCaller() {
  const [deck,setDeck]=useGameState("caller.deck", () => shuffle(range(90).map(i => i + 1)));
  const [count,setCount]=useGameState("caller.count", 0);
  const start=()=>{setDeck(shuffle(range(90).map(i=>i+1)));setCount(0);};
  const called=deck.slice(0,count);
  return <div className="mg-housie">
    <p>Give each player a paper ticket. Use the board to verify that their claimed numbers were called.</p>
    <div className="mg-housie-top"><div><span className="eyebrow">Current number</span><strong aria-live="polite">{called.at(-1)??"—"}</strong></div>
      <div><b>{count} of 90 called</b><div className="og-row">
        <button className="btn btn-sun" disabled={count>=deck.length} onClick={()=>setCount(n=>Math.min(n+1,deck.length))}>Call next number</button>
        <button className="btn btn-white" onClick={()=>{if(!count||confirm("Start a new draw?"))start();}}>Reset draw</button>
      </div></div></div>
    <div className="mg-number-grid" aria-label="Called numbers">{range(90).map(i=><span key={i} className={called.includes(i+1)?"called":""}>{i+1}</span>)}</div>
  </div>;
}

const spotSymbols = [
  ["🌕", "🌖"], ["🌒", "🌘"], ["🕐", "🕑"], ["🕓", "🕔"], ["❤️", "🧡"],
  ["🙂", "🙃"], ["😐", "😑"], ["🍏", "🍎"], ["🍋", "🍊"], ["🔑", "🗝️"],
  ["💿", "📀"], ["☀️", "🌤️"], ["🌂", "☂️"], ["📗", "📘"], ["🚌", "🚎"],
  ["🦊", "🐺"], ["💌", "📩"], ["🔷", "🔹"], ["🌷", "🌹"], ["🎧", "🎤"],
  ["🌵", "🪴"], ["🎲", "🧩"], ["🏀", "⚽"], ["🐢", "🐸"], ["🌟", "⭐"],
  ["🎬", "🎥"], ["📷", "📹"], ["🚀", "🛸"], ["👑", "🎩"], ["🚲", "🛴"],
  ["🧋", "🥤"], ["🧁", "🍰"], ["🎈", "🎀"], ["🔒", "🔓"], ["🕯️", "💡"], ["🟣", "🔵"],
];
const spotLevels = [
  { name: "First look", size: 4, changes: 5, seconds: 45 },
  { name: "Close call", size: 5, changes: 6, seconds: 38 },
  { name: "Eagle eye", size: 6, changes: 7, seconds: 32 },
];
const spotMarks = ["dot", "diamond", "dash"] as const;
const spotCorners = ["top left", "top right", "bottom right", "bottom left"] as const;
type SpotTile = { emoji: string; mark: number; corner: number };
type SpotPhase = "ready" | "playing" | "intermission" | "timed-out" | "finished";
type SpotRound = { level: number; tiles: [SpotTile, SpotTile][]; changed: number[]; found: number[]; deadline: number; phase: SpotPhase };
const wrongTapPenalty = 4;
const nextLevelDelay = 30;

function newSpotRound(level: number): SpotRound {
  const { size, changes, seconds } = spotLevels[level];
  const count = size * size;
  const changed = shuffle(range(count)).slice(0, changes);
  const tiles = shuffle(spotSymbols).slice(0, count).map(([emoji, alternate], index): [SpotTile, SpotTile] => {
    const original = { emoji, mark: Math.floor(Math.random() * spotMarks.length), corner: Math.floor(Math.random() * spotCorners.length) };
    const change = changed.indexOf(index);
    if (change < 0) return [original, original];
    if (level === 0 || (level === 1 && change % 2 === 0)) return [original, { ...original, emoji: alternate }];
    if (change % 2 === 0) return [original, { ...original, corner: (original.corner + 1 + Math.floor(Math.random() * 3)) % 4 }];
    return [original, { ...original, mark: (original.mark + 1 + Math.floor(Math.random() * 2)) % 3 }];
  });
  return { level, tiles, changed, found: [], deadline: Date.now() + seconds * 1000, phase: "playing" };
}

function SpotSwitch() {
  const [round, setRound] = useGameState<SpotRound>("spot.challenge", { level: 0, tiles: [], changed: [], found: [], deadline: 0, phase: "ready" });
  const [now, setNow] = useState(() => Date.now());
  const [miss, setMiss] = useState<number | null>(null);
  const { level, tiles, changed, found, phase, deadline } = round;
  const settings = spotLevels[level];
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  const start = useCallback((next: number) => {
    setNow(Date.now());
    setMiss(null);
    setRound(newSpotRound(next));
  }, [setRound]);

  useEffect(() => {
    if (phase !== "playing" && phase !== "intermission") return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current < deadline) return;
      if (phase === "intermission") start(level + 1);
      else setRound(previous => previous.deadline === deadline && previous.phase === "playing" ? { ...previous, phase: "timed-out" } : previous);
    };
    tick();
    const interval = window.setInterval(tick, 150);
    return () => window.clearInterval(interval);
  }, [deadline, level, phase, setRound, start]);

  useEffect(() => {
    if (miss === null) return;
    const timer = window.setTimeout(() => setMiss(null), 600);
    return () => window.clearTimeout(timer);
  }, [deadline, miss]);

  function pick(index: number) {
    const current = Date.now();
    if (phase !== "playing" || current >= deadline || found.includes(index)) return;
    setNow(current);
    if (!changed.includes(index)) {
      setMiss(index);
      setRound(previous => {
        if (previous.phase !== "playing" || current >= previous.deadline) return previous;
        const nextDeadline = previous.deadline - wrongTapPenalty * 1000;
        return { ...previous, deadline: nextDeadline, phase: nextDeadline <= current ? "timed-out" : "playing" };
      });
      return;
    }

    setMiss(null);
    setRound(previous => {
      if (previous.phase !== "playing" || current >= previous.deadline || previous.found.includes(index)) return previous;
      const next = [...previous.found, index];
      if (next.length < settings.changes) return { ...previous, found: next };
      if (level === spotLevels.length - 1) return { ...previous, found: next, phase: "finished" };
      return { ...previous, found: next, deadline: current + nextLevelDelay * 1000, phase: "intermission" };
    });
  }

  return <>
    <div className="mg-spot-hud">
      <div><span className="eyebrow">Level {level + 1} of {spotLevels.length}</span><h2>{settings.name}</h2></div>
      {phase === "playing"
        ? <div className="mg-spot-timer" data-urgent={seconds <= 10} role="timer" aria-label="Seconds remaining">{seconds}s</div>
        : phase !== "intermission" && <button className="btn btn-sun" type="button" onClick={() => start(phase === "timed-out" ? level : 0)}>
          {phase === "timed-out" ? "Retry level" : phase === "finished" ? "Play again" : "Start level"}
        </button>}
    </div>
    {phase === "ready" && <p className="mg-spot-rule">Compare the boards. Tap a changed emoji or corner mark. A wrong tap costs {wrongTapPenalty} seconds.</p>}
    {phase === "playing" && <div className="mg-spot-progress">
      <progress aria-label="Switches found" max={settings.changes} value={found.length} />
      <span>{found.length}/{settings.changes} found</span>
    </div>}
    {phase === "intermission" && <div className="mg-spot-intermission">
      <strong role="status">Level cleared!</strong>
      <span role="timer" aria-label="Seconds until next level">{seconds}s</span>
      <button className="btn btn-sun btn-sm" type="button" onClick={() => start(level + 1)}>Start now</button>
    </div>}
    {tiles.length > 0 && <div className="mg-compare">
      {["Original", "Remix"].map((side, sideIndex) => <section className="mg-spot-board" key={side} aria-label={side}>
        <h3>{side}</h3>
        <div className="mg-object-grid" style={{ gridTemplateColumns: `repeat(${settings.size}, minmax(0, 1fr))` }}>
          {tiles.map((pair, index) => {
            const isFound = found.includes(index);
            const tile = pair[sideIndex];
            return <button key={index} type="button" disabled={phase !== "playing" || isFound}
              className={isFound ? "matched" : phase === "timed-out" && changed.includes(index) ? "missed" : miss === index ? "wrong" : ""}
              aria-label={`${side} item ${index + 1}: ${tile.emoji}, ${spotMarks[tile.mark]} at ${spotCorners[tile.corner]}`} onClick={() => pick(index)}>
              <span aria-hidden="true">{tile.emoji}</span>
              <i aria-hidden="true" className="mg-spot-mark" data-shape={spotMarks[tile.mark]} data-corner={tile.corner} />
            </button>;
          })}
        </div>
      </section>)}
    </div>}
    {phase !== "ready" && <p className="mg-spot-feedback" role="status">
      {phase === "finished" ? "All three levels cleared." : phase === "timed-out" ? `Time’s up. ${found.length} of ${settings.changes} found.` : miss !== null ? `No switch there. −${wrongTapPenalty}s` : phase === "playing" ? `${found.length} of ${settings.changes} found. Wrong tap: −${wrongTapPenalty}s` : ""}
    </p>}
  </>;
}

const pairs=["🍓","🦊","🎈","🍋","🎧","⭐","🪴","🚲"];
function MemoryMatch() {
  const [cards,setCards]=useGameState("memory.cards", () => shuffle([...pairs,...pairs]));
  const [open,setOpen]=useGameState<number[]>("memory.open", []);
  const [found,setFound]=useGameState<number[]>("memory.found", []);
  const [moves,setMoves]=useGameState("memory.moves", 0);
  const reset=()=>{setCards(shuffle([...pairs,...pairs]));setOpen([]);setFound([]);setMoves(0);};
  useEffect(()=>{
    if(open.length!==2)return;
    const timer=setTimeout(()=>setOpen([]),700);
    return()=>clearTimeout(timer);
  },[open]);
  function reveal(i:number) {
    if(open.length===2||open.includes(i))return;
    if(!open.length){setOpen([i]);return;}
    setMoves(m=>m+1);
    if(cards[open[0]]===cards[i]){setFound(p=>[...p,open[0],i]);setOpen([]);}
    else setOpen([open[0],i]);
  }
  return <><div className="og-row"><b>{moves} {moves===1?"move":"moves"}</b><button className="btn btn-white" onClick={reset}>Shuffle cards</button></div>
    <div className="mg-object-grid mg-memory">{cards.map((card,i)=>{
      const shown=open.includes(i)||found.includes(i);
      return <button key={i} type="button" className={found.includes(i)?"matched":""} disabled={found.includes(i)}
        aria-label={shown?`Card ${i+1}: ${card}`:`Reveal card ${i+1}`} onClick={()=>reveal(i)}>{shown?card:"?"}</button>;
    })}</div><p role="status">{found.length===16?`All eight pairs in ${moves} moves!`:`${found.length/2} of 8 pairs found.`}</p></>;
}

const words=[["chai","A hot drink with masala"],["meetup","A plan to meet people"],["gulab","Hindi for rose"],
  ["monsoon","The rainy season"],["weekend","Saturday and Sunday"],["jalebi","A spiral-shaped sweet"],["guitar","An instrument with strings"]];
function scramble(word:string) {
  const mixed=shuffle([...word]).join("");
  return (mixed===word?word.slice(1)+word[0]:mixed).toUpperCase();
}
function WordScramble() {
  const [index,setIndex]=useGameState("words.index", 0),[letters,setLetters]=useGameState("words.letters", "AIHC"),[guess,setGuess]=useGameState("words.guess", ""),[result,setResult]=useGameState("words.result", "");
  const [word,hint]=words[index];
  function next() {
    const i=(index+1)%words.length;setIndex(i);setLetters(scramble(words[i][0]));setGuess("");setResult("");
  }
  return <><strong className="mg-scrambled">{letters}</strong><p>Hint · {hint}</p>
    <form onSubmit={e=>{e.preventDefault();setResult(guess.trim().toLowerCase()===word?"Correct!":"Try a different order.");}}>
      <label>Your word<input value={guess} onChange={e=>setGuess(e.target.value)} autoComplete="off" required /></label>
      <div className="og-row"><button className="btn btn-sun">Check answer</button><button className="btn btn-white" type="button" onClick={next}>Next word</button></div>
    </form><p role="status">{result}</p></>;
}

type Point = [number, number];
function drawSegment(ctx: CanvasRenderingContext2D, from: Point, to: Point) {
  ctx.lineWidth=5;ctx.lineCap="round";ctx.strokeStyle="#2b380e";
  ctx.beginPath();ctx.moveTo(...from);ctx.lineTo(...to);ctx.stroke();
}
function SketchBot() {
  const [phase,setPhase]=useGameState<"ready"|"draw"|"guess"|"finished">("sketch.phase", "ready");
  const [names,setNames]=useGameState<string[]>("sketch.names", []);
  const [players,setPlayers]=useGameState("sketch.players", 5);
  const [round,setRound]=useGameState("sketch.round", 0),[score,setScore]=useGameState("sketch.score", {humans:0,bot:0});
  const [guess,setGuess]=useGameState("sketch.guess", ""),[status,setStatus]=useGameState("sketch.status", "");
  const [savedStrokes, setSavedStrokes] = useGameState<Point[][]>("sketch.strokes", []);
  const canvas=useRef<HTMLCanvasElement>(null),strokes=useRef(savedStrokes),line=useRef<Point[]|null>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    strokes.current.forEach(stroke => {
      for (let i = 1; i < stroke.length; i++) drawSegment(ctx, stroke[i - 1], stroke[i]);
    });
  }, []);
  const answer=names[round];
  function clear() {
    strokes.current=[];line.current=null;setSavedStrokes([]);
    const c=canvas.current;c?.getContext("2d")?.clearRect(0,0,c.width,c.height);
  }
  function begin() {
    if(!round||phase==="finished")setNames(shuffle(sketchTopics));
    if(phase==="finished"){setRound(0);setScore({humans:0,bot:0});}
    clear();setStatus("");setGuess("");setPhase("draw");
  }
  function paint(e:PointerEvent<HTMLCanvasElement>,start:boolean) {
    if(phase!=="draw"||(!start&&!line.current))return;
    const c=e.currentTarget, bounds=c.getBoundingClientRect(),ctx=c.getContext("2d");
    if(!ctx)return;
    const p:Point=[(e.clientX-bounds.x)*c.width/bounds.width,(e.clientY-bounds.y)*c.height/bounds.height];
    if(start){c.setPointerCapture(e.pointerId);line.current=[p];strokes.current.push(line.current);return;}
    const previous=line.current!.at(-1)!;
    if(strokes.current.flat().length>=2500||Math.hypot(p[0]-previous[0],p[1]-previous[1])<2)return;
    line.current!.push(p);drawSegment(ctx,previous,p);
  }
  function scoreRound() {
    const bot=sketchGuess(strokes.current),human=guess.trim().toLowerCase().replace(/^(a|an|the) /,"");
    setScore(s=>({humans:s.humans+Number(bot!==answer),bot:s.bot+Number(bot===answer)}));
    setStatus(`It was ${answer?.toLowerCase()}. ${human===answer?.toLowerCase()?"Team guessed right.":"Team missed it."} Bot: ${bot?.toLowerCase()??"no guess"}.`);
    setRound(round+1);setPhase(round+1>=players?"finished":"ready");
  }
  return <>
    <p>Pass the phone to each drawer. The on-device sketch matcher scores a point if it gets the sketch right. Otherwise the humans score.</p>
    <div className="og-row"><span className="pill">Humans {score.humans} · Bot {score.bot}</span><span>Round {Math.min(round+1,players)} of {players}</span></div>
    {phase==="ready"&&round===0&&<label>Players<select value={players} onChange={e=>setPlayers(Number(e.target.value))}><option>4</option><option>5</option></select></label>}
    {(phase==="ready"||phase==="finished")&&<button className="btn btn-sun" onClick={begin}>{phase==="finished"?"Play again":`Reveal prompt for player ${round+1}`}</button>}
    {phase==="draw"&&<p><strong>Private prompt · Draw a {answer?.toLowerCase()}.</strong></p>}
    <canvas hidden={phase!=="draw"&&phase!=="guess"} ref={canvas} className="mg-sketch" width={720} height={360} aria-label="Drawing surface"
      onPointerDown={e=>paint(e,true)} onPointerMove={e=>paint(e,false)} onLostPointerCapture={()=>{line.current=null;setSavedStrokes(strokes.current);}} />
    {phase==="draw"&&<div className="og-row"><button className="btn btn-white" onClick={clear}>Clear</button><button className="btn btn-ink"
      onClick={()=>{if(strokes.current.flat().length<5){setStatus("Add a few strokes first.");return;}setStatus("");setPhase("guess");}}>Pass to guessers</button></div>}
    {phase==="guess"&&<form onSubmit={e=>{e.preventDefault();scoreRound();}}><label>Team guess<input required value={guess} onChange={e=>setGuess(e.target.value)} /></label><button className="btn btn-sun">Reveal result</button></form>}
    <p role="status">{status} {phase==="finished"&&(score.humans===score.bot?"Tie game.":score.humans>score.bot?"Humans win.":"Bot wins.")}</p>
  </>;
}

