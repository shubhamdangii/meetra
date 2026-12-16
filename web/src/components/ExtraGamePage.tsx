"use client";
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
  return <div className="wrap game-wrap mg-native-game">
    <Link className="btn btn-white btn-sm back-btn" href="/games/">‹ All games</Link>
    <section className="mg-native-header">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={image} width={540} height={360} />
      <div className="gm-head">
        <span className="eyebrow">{game.players}</span><h1>{game.name}</h1><p>{game.line}</p>
        {game.id === "housie" && <>
          <p>Free to play. Use digital tickets in an online room, or bring paper tickets and use the number caller.</p>
          <Link className="btn btn-sun" href="/play/?game=housie">Play online with friends</Link>
        </>}
        {!playing && <p className="fine">{game.id === "housie" ? "Give each player a ticket and call numbers one at a time." : game.id === "spot-the-switch" ? "Compare both boards and tap the differences before time runs out." : game.id === "memory-match" ? "Flip two cards at a time to find matching pairs." : game.id === "word-scramble" ? "Use the clue to rearrange the letters." : "Take turns drawing the prompt and guess the sketch."} Your round stays in this tab through a refresh when storage is available.</p>}
        {!playing && <button className="btn btn-ink" type="button" onClick={()=>setPlaying(true)}>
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

const objects = [
  ["🙂","🙁"],["🌕","🌗"],["☕","🥤"],["🍏","🍎"],["🐈","🐕"],["🎸","🎻"],["👟","🥾"],["🎈","🎀"],
  ["🌂","☂️"],["👓","🕶️"],["📗","📕"],["🚌","🚎"],["🥕","🌽"],["🚲","🛴"],["🍋","🍊"],["🎧","🎤"],
  ["🌵","🪴"],["🫖","🧉"],["🍇","🫐"],["🎲","🧩"],["🍰","🧁"],["🐢","🐸"],["🎬","🎥"],["🥁","🎷"],
  ["📷","📹"],["🦋","🐝"],["🍍","🥭"],["🚀","🛸"],["👑","🎩"],["🔑","🔒"],["⚽","🏀"],["🌷","🌻"],
  ["🐙","🦑"],["🦊","🐺"],["🥐","🥨"],["❄️","💧"],
];
const spotLevels = [{ size: 4, changes: 4 }, { size: 5, changes: 5 }, { size: 6, changes: 5 }];
const roundSeconds = 60;
const intermissionSeconds = 30;
type SpotPhase = "ready" | "playing" | "intermission" | "timed-out" | "finished";

function SpotSwitch() {
  const [level, setLevel] = useGameState("spot.level", 0);
  const [board, setBoard] = useGameState<string[][]>("spot.board", []);
  const [changed, setChanged] = useGameState<number[]>("spot.changed", []);
  const [found, setFound] = useGameState<number[]>("spot.found", []);
  const [phase, setPhase] = useGameState<SpotPhase>("spot.phase", "ready");
  const [deadline, setDeadline] = useGameState("spot.deadline", 0);
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const [miss, setMiss] = useState<number | null>(null);
  const { size, changes } = spotLevels[level];

  const start = useCallback((next: number) => {
    const { size, changes } = spotLevels[next];
    const cells = size * size;
    setLevel(next);
    setBoard(shuffle(objects).slice(0, cells));
    setChanged(shuffle(range(cells)).slice(0, changes));
    setFound([]);
    setMiss(null);
    setSeconds(roundSeconds);
    setDeadline(Date.now() + roundSeconds * 1000);
    setPhase("playing");
  }, []);

  useEffect(() => {
    if (phase !== "playing" && phase !== "intermission") return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining > 0) return;
      if (phase === "intermission") start(level + 1);
      else setPhase("timed-out");
    };
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
  }, [deadline, level, phase, start]);

  function pick(index: number) {
    if (phase !== "playing" || Date.now() >= deadline || found.includes(index)) return;
    if (!changed.includes(index)) {
      setMiss(index);
      return;
    }
    setMiss(null);
    const nextFound = [...found, index];
    setFound(nextFound);
    if (nextFound.length !== changes) return;
    if (level === spotLevels.length - 1) {
      setPhase("finished");
      return;
    }
    setSeconds(intermissionSeconds);
    setDeadline(Date.now() + intermissionSeconds * 1000);
    setPhase("intermission");
  }

  return <>
    <div className="og-row">
      <strong>Level {level + 1} of {spotLevels.length}</strong>
      {phase === "playing" && <span className="pill" role="timer">{seconds}s</span>}
      {phase === "ready" && <button className="btn btn-sun" onClick={() => start(0)}>Start level</button>}
      {phase === "timed-out" && <button className="btn btn-sun" onClick={() => start(level)}>Retry level</button>}
      {phase === "finished" && <button className="btn btn-sun" onClick={() => start(0)}>Play again</button>}
    </div>
    <p>Compare the two {size} × {size} boards and tap the {changes} objects that changed. You get one minute per level.</p>
    {phase === "intermission" && <div className="og-row mg-spot-intermission">
      <strong role="status">Level cleared! Level {level + 2} starts in</strong>
      <span className="pill" role="timer">{seconds}s</span>
      <button className="btn btn-sun" onClick={() => start(level + 1)}>Start now</button>
    </div>}
    {board.length > 0 && <div className="mg-compare">
      {["Left", "Right"].map((side, sideIndex) => <section key={side}>
        <h3>{side}</h3>
        <div className="mg-object-grid" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
          {board.map((pair, index) => {
            const isChanged = changed.includes(index);
            const isFound = found.includes(index);
            const object = pair[sideIndex === 1 && isChanged ? 1 : 0];
            return <button key={index} type="button" disabled={phase !== "playing" || isFound}
              className={isFound ? "matched" : phase === "timed-out" && isChanged ? "missed" : miss === index ? "wrong" : ""}
              aria-label={`${side} item ${index + 1} ${object}`} onClick={() => pick(index)}>{object}</button>;
          })}
        </div>
      </section>)}
    </div>}
    {phase !== "ready" && phase !== "intermission" && <p role="status">
      {phase === "finished" ? "All three levels cleared." : `${phase === "timed-out" ? "Time’s up. " : ""}${found.length} of ${changes} found.`}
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

