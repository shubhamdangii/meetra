"use client";
import "./games.css";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DECKS, PARTY } from "@/lib/games";
import { HousieRoom } from "./HousieRoom";
import { GameDirectoryControls, LiveGameDirectory } from "./LiveGameDirectory";
import { useAuth } from "./AuthProvider";
import { useGameExitGuard } from "./useGameExitGuard";

const games = [{id:"housie",name:"Housie"}, ...DECKS, ...PARTY];
const gameName = (id: string) => games.find(g => g.id === id)?.name ?? id;
const clean = (s: string) => s.trim().toUpperCase();
const problem = (e: unknown) => typeof e === "object" && e && "message" in e ? String(e.message) : "Connection interrupted. Try again.";
type Player = { id: string; name: string; seat: number; alive: boolean; score: number; here: boolean; ready?: boolean };
type Room = { code: string; game: string; mode: string; min: number; host: string; me: string; phase: string; round: number; revision: number; ready_epoch?: number;
  actor: string | null; result: string; question: string | null; options: string[] | null; deadline: string | null;
  hint: string | null; avoid: string[] | null; secret: string | null; insight: string | null; partner: string | null; sent: boolean;
  players: Player[]; lines: { id: number; name: string; text: string }[] };
type Summary = Pick<Room,"game"|"code"|"phase">;

export default function OnlineGames() {
  const params = useSearchParams(), auth = useAuth();
  const room = clean(params.get("room") ?? ""), invite = clean(params.get("invite") ?? ""), game = params.get("game") ?? "";
  if (!auth.ready) return <section className="wrap page-hero" role="status">Loading your account…</section>;
  if (!auth.session || !auth.client) return <section className="wrap page-hero" data-ui-polish="room-guest"><h1>Play online with friends</h1>
    <p>Log in to join {invite || room ? `room ${invite || room}` : "a room"} from your own phone.</p>
    <Link prefetch={false} className="btn btn-sun" href="/login/" onClick={() => auth.rememberNext(`/play/?${params.toString()}`)}>Log in to play</Link></section>;
  return <main className="wrap og-wrap" data-ui-polish={room ? undefined : "room-lobby"} key={auth.session.user.id}>
    <Link prefetch={false} className="btn btn-white btn-sm" href="/games/">‹ All games</Link>
    {room ? <GameRoom key={room} code={room} sb={auth.client} /> : <Lobby key={invite+game} sb={auth.client} invite={invite} initial={game} />}
  </main>;
}

function Lobby({ sb, invite, initial }: { sb: SupabaseClient; invite: string; initial: string }) {
  const router = useRouter();
  const [game,setGame] = useState(games.some(g=>g.id===initial) ? initial : "trivia");
  const [code,setCode] = useState(invite), [rooms,setRooms] = useState<Summary[]>([]), [error,setError] = useState("");
  const [busy,setBusy] = useState(false), lock = useRef(false), request = useRef<Record<string,string>>({});
  useEffect(() => { let active=true; void sb.rpc("game_room_list").then(({data,error})=>{
    if(active) { if(error) setError(problem(error)); else setRooms(data ?? []); }
  }); return ()=>{active=false;}; },[sb]);
  async function enter(action:"join"|"create"|"match") {
    if(lock.current) return;
    const entered = clean(code);
    if(action==="join" && !/^(?:[A-Z0-9]{6}|[A-F0-9]{8})$/.test(entered)) return setError("Enter the room code from your invite.");
    if(action==="join" && entered.length===6) return router.push(`/santa/?code=${entered}`);
    if(action!=="join" && game==="secret-santa") return router.push("/santa/");
    lock.current=true; setBusy(true); setError("");
    try {
      const key=action+"|"+game;
      const nonce=request.current[key]??(request.current[key]=crypto.randomUUID());
      const {data,error}= action==="match" ? await sb.rpc("game_quick_match",{p_game:game,p_request:nonce})
        : await sb.rpc("game_room_enter",action==="join" ? {p_code:entered} : {p_game:game,p_request:nonce});
      if(error) throw error;
      router.push(`/play/?room=${encodeURIComponent(data)}`);
    } catch(e) {setError(problem(e));} finally {lock.current=false;setBusy(false);}
  }
  return <><h1>Online game rooms</h1>
    <div className="og-columns"><section className="panel og-panel"><h2>Join friends</h2>
    <form onSubmit={e=>{e.preventDefault();void enter("join");}}><label>Room code<input value={code} maxLength={8} autoCapitalize="characters" autoComplete="off" onChange={e=>setCode(clean(e.target.value))} required /></label><button className="btn btn-sun" disabled={busy}>Join room</button></form></section>
    <section className="panel og-panel"><h2>Start a game</h2><label>Game<select aria-label="Game" value={game} onChange={e=>{setGame(e.target.value);request.current={};}}>{games.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
    <button className="pill" disabled={busy} onClick={()=>{
      const others=games.filter(g=>g.id!==game);
      setGame(others[Math.floor(Math.random()*others.length)].id);
    }}>Pick a random game</button>
    <button className="btn btn-ink" disabled={busy} onClick={()=>enter("create")}>Create friends’ room</button>
    {game!=="secret-santa" && <button className="btn btn-white" disabled={busy} onClick={()=>enter("match")}>Quick match with other players</button>}</section></div>
    <LiveGameDirectory title={gameName} />
    {error && <p role="alert">{error}</p>}
    {!!rooms.length && <section className="panel og-panel"><h2>Your rooms</h2>{rooms.map(r=><Link prefetch={false} key={r.code} href={`/play/?room=${r.code}`}>{gameName(r.game)} · {r.code} · {r.phase}</Link>)}</section>}
  </>;
}

function GameRoom({code,sb}:{code:string;sb:SupabaseClient}) {
  const router=useRouter();
  const [room,setRoom]=useState<Room|null>(null), [loadError,setLoadError]=useState(""), [error,setError]=useState("");
  const [busy,setBusy]=useState(false), [copied,setCopied]=useState(false), lock=useRef(false), seq=useRef(0);
  const reading=useRef(false), queued=useRef(false), mounted=useRef(false);
  const load=useCallback(async function refresh(){
    if (!mounted.current || document.hidden) return;
    if (lock.current || reading.current) { queued.current=true; return; }
    reading.current=true; queued.current=false;
    const at=++seq.current;
    try {
      const {data,error}=await sb.rpc("game_room_view",{p_code:code});
      if(at!==seq.current) return;
      if(error) throw error;
      setRoom(data);setLoadError("");
    } catch(e) {if(at===seq.current) setLoadError(problem(e));}
    finally {
      reading.current=false;
      if (queued.current && !lock.current && mounted.current) void refresh();
    }
  },[code,sb]);
  useEffect(()=>{mounted.current=true;let active=true,connected=false;let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{if(!document.hidden&&!lock.current) await load();if(active) timer=setTimeout(poll,connected?15000:2500);};
    const wake=()=>{if(!document.hidden) void load();};
    const channel=sb.channel("online-game-"+code).on("postgres_changes",{event:"UPDATE",schema:"public",table:"game_room_updates",filter:"code=eq."+code},wake)
      .subscribe(status=>{connected=status==="SUBSCRIBED";if(connected)wake();});
    void poll();document.addEventListener("visibilitychange",wake);window.addEventListener("online",wake);
    return ()=>{mounted.current=false;queued.current=false;active=false;++seq.current;clearTimeout(timer);void sb.removeChannel(channel);document.removeEventListener("visibilitychange",wake);window.removeEventListener("online",wake);};
  },[load,sb,code]);
  const act=async(action:string,value="")=>{
    if(lock.current||!room) return false;
    lock.current=true;++seq.current;setBusy(true);setError("");
    try {
      const request = action === "ready"
        ? sb.rpc("set_game_room_ready", { p_code: code, p_epoch: room.ready_epoch, p_ready: value === "true" })
        : action === "start-ready" || action === "rematch"
          ? sb.rpc("launch_game_room", { p_code: code, p_revision: room.revision, p_rematch: action === "rematch" })
          : sb.rpc("game_room_act", { p_code: code, p_action: action, p_revision: room.revision, p_value: value });
      const { data, error } = await request;
      if(error) throw error;
      if(action==="leave") router.replace("/play/"); else {setRoom(data);setLoadError("");}
      return true;
    } catch(e){setError(problem(e));queued.current=true;return false;}
    finally{lock.current=false;setBusy(false);if(queued.current&&action!=="leave")void load();}
  };
  useGameExitGuard(!!room && room.phase !== "lobby" && room.phase !== "finished", true);
  if(!room) return <section className="og-panel"><p role="status">{loadError||"Opening room…"}</p>{loadError && <><button className="btn btn-white" onClick={load}>Retry</button><Link prefetch={false} href={`/play/?invite=${encodeURIComponent(code)}`}>Join with this code</Link></>}</section>;
  const host=room.me===room.host, lobby=room.phase==="lobby", done=room.phase==="finished", result=room.phase==="result";
  const readyCheck = typeof room.ready_epoch === "number" && (lobby || done);
  const playerReady = room.players.find(player => player.id === room.me)?.ready === true;
  const missing = Math.max(0, room.min - room.players.length);
  const waiting = room.players.filter(player => player.id !== room.host && (!player.here || !player.ready)).length;
  const launchDisabled = busy || missing > 0 || (readyCheck && waiting > 0);
  const readinessLabel = missing > 0
    ? `Invite ${missing} more to start.`
    : waiting > 0
      ? `Waiting for ${waiting} ${waiting === 1 ? "player" : "players"} to be online and ready.`
      : "Everyone’s ready.";

  const readyControls = readyCheck && (
    <div className="og-ready-controls">
      <p role="status">{readinessLabel}</p>
      {!host && <button type="button" className={playerReady ? "btn btn-ink" : "btn btn-sun"} aria-pressed={playerReady}
        disabled={busy} onClick={() => void act("ready", String(!playerReady))}>
        {done ? "Ready for rematch" : "I’m ready"}
      </button>}
    </div>
  );
  async function share(){const u=new URL(location.href);u.search=new URLSearchParams({invite:code}).toString();try{await navigator.clipboard.writeText(u.href);setCopied(true);}catch{setError(`Share room code ${code} with your friends.`);}}
  return <><h1>{gameName(room.game)}</h1><section className="panel og-panel"><div className="og-row"><b>Room {code}</b><button className="pill" onClick={share}>{copied?"Invite link copied":"Copy invite link"}</button></div>
    {lobby && copied && <p role="status">{room.players.length === 1 ? "This game takes two. Invite a friend! 👀" : "Look who showed up on time!"}</p>}
    <h2>{room.players.length} players joined</h2>{!host&&!room.players.find(p=>p.id===room.host)?.here&&<button className="pill" disabled={busy} onClick={()=>act("host")}>Take over as host</button>}<ul className="og-roster">{room.players.map(p=><li key={p.id}>{p.name}{p.id===room.me?" (you)":""}{p.id===room.host?" · Host":""}{!p.here?" · Away":""}{!p.alive?" · Out":""}{p.score>0?` · ${p.score} pt`:""}{readyCheck && p.id !== room.host && p.here && <span className="og-ready-badge" data-ready={p.ready === true}>{p.ready ? "Ready" : "Not ready"}</span>}</li>)}</ul>{host && !done && <GameDirectoryControls sb={sb} code={code} lobby={lobby} />}</section>
    {loadError&&<p role="status">Reconnecting. {loadError} <button className="pill" onClick={load}>Retry</button></p>}
    {error&&<p role="alert">{error}</p>}
    <section className="panel og-panel" aria-label="Current round">
    {lobby ? <>
      <h2>Waiting for players</h2>
      {readyCheck ? readyControls : <p>{missing ? `Invite ${missing} more to start.` : host ? "Everyone’s in? Start when you’re ready." : "The host can start the game."}</p>}
      {host && <button className="btn btn-sun" onClick={() => void act(readyCheck ? "start-ready" : "start")} disabled={launchDisabled}>Start game</button>}
    </> : result || done ? <>
      <h2>{done ? "Game finished" : `Round ${room.round} result`}</h2>
      <p className="og-result">{room.result}</p>
      {done && readyControls}
      {host && (done ? <div className="og-row">
        {readyCheck && <button className="btn btn-sun" disabled={launchDisabled} onClick={() => void act("rematch")}>Rematch</button>}
        <button className={readyCheck ? "btn btn-white" : "btn btn-sun"} disabled={busy} onClick={() => void act("lobby")}>Reopen lobby</button>
      </div> : <button className="btn btn-sun" disabled={busy} onClick={() => void act("next")}>Next round</button>)}
    </> :
    room.mode==="housie" ? <HousieRoom sb={sb} code={code} revision={room.revision} host={host} /> : <Round key={`${room.round}:${room.phase}`} room={room} busy={busy} act={act}/>}</section>
    <div className="og-row">{host&&!done&&!lobby&&<button className="pill" disabled={busy} onClick={()=>{if(confirm("End the game for everyone?"))void act("end");}}>End game</button>}
    <button className="pill" disabled={busy} onClick={()=>{if(confirm(lobby||done?"Leave this room?":"Leaving ends this game for the group. Leave now?"))void act("leave");}}>Leave room</button></div></>;
}

type RoundProps={room:Room;busy:boolean;act:(action:string,value?:string)=>Promise<boolean>};
function Round({room:r,busy,act}:RoundProps) {
  const [answer,setAnswer]=useState(""),[line,setLine]=useState(""),[statements,setStatements]=useState(["","",""]),[lie,setLie]=useState("1");
  const [now,setNow]=useState(Date.now),[showSecret,setShowSecret]=useState(false);
  const deadline=r.deadline?Date.parse(r.deadline):null;
  useEffect(()=>{if(deadline===null)return;const t=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(t);},[deadline]);
  const timeoutSent=useRef(false);
  useEffect(()=>{if(deadline!==null&&now>=deadline&&!busy&&!timeoutSent.current){timeoutSent.current=true;void act("timeout");}},[now,deadline,busy,act]);
  const player=(id:string|null)=>r.players.find(p=>p.id===id);
  const actor=r.actor===r.me, alive=player(r.me)?.alive, roleGame=["mafia","undercover"].includes(r.mode);
  const isVoter=["vote","mafia","undercover"].includes(r.mode), guessing=["guess","clue","head"].includes(r.mode);
  const voting=r.phase!=="night"||r.secret!=="Town";
  const canText=alive&&!r.sent&&(r.mode==="table"||(["turn","story","word","song"].includes(r.mode)&&actor)||guessing&&(r.mode==="guess"||(r.mode==="clue"?!actor:actor)));
  const prompt=r.question||({undercover:"Give a clue about your word, then vote.",mafia:r.phase==="night"?"Night falls":"Discuss and vote someone out.",head:"Guess the hidden word.",clue:r.game==="taboo"?"Describe the hidden word.":"Act out the hidden film.",truths:"Two truths and a lie"}[r.mode]);
  const canChat=alive&&r.mode!=="story"&&r.phase!=="night"&&(r.mode!=="pairs"||!!r.partner);
  return <><small>Round {r.round}</small><h2>{prompt}</h2>
    {deadline!==null&&<span role="timer">{Math.max(0,Math.ceil((deadline-now)/1000))} seconds left</span>}
    {r.mode==="word"&&<p>{r.result?`Last word: ${r.result}. Start with ${r.result.slice(-1).toUpperCase()}.`:"Choose the first word in this theme."}</p>}
    {r.mode==="song"&&<p>Sing or type a song starting with the letter above.</p>}
    {["clue","head","turn","story","word","song","truths"].includes(r.mode)&&<b>{actor?"Your turn":`${player(r.actor)?.name}’s turn`}</b>}
    {r.mode==="pairs"&&<b>{r.partner?`Your partner: ${player(r.partner)?.name}`:"You have a bye. Join the next pairing."}</b>}
    {r.game==="dumb-charades"&&<p>{actor?"Open your private film. Mime it on a call or send a silent emoji clue in the room.":"Guess the film from your friend’s gestures or emoji clues."}</p>}
    {r.game==="trivia"&&<p>First correct answer scores a point. First to seven wins.</p>}
    {r.mode==="head"&&<p>{actor?"Read your friends’ clues and enter your guess.":"Open the private card and send a clue without naming the answer."}</p>}
    {r.result&&roleGame&&<p>{r.result}</p>}
    {(r.secret||r.hint)&&<div><button className="pill" onClick={()=>setShowSecret(!showSecret)}>{showSecret?"Hide private card":"Show my private card"}</button>
      {showSecret&&<p><strong>{r.secret||r.hint}</strong>{r.avoid?.length?` · Avoid: ${r.avoid.join(", ")}`:""}{r.insight&&<><br/>{r.insight}</>}</p>}</div>}
    {r.phase==="night"&&<p>{!alive?"You’re observing.":r.secret==="Town"?"Wait for daylight.":r.secret==="Doctor"?"Choose someone to save.":r.secret==="Detective"?"Choose someone to investigate.":"Choose a player for the night."}</p>}
    {r.sent&&<p role="status">Response received. Waiting for the other players.</p>}
    {isVoter&&alive&&!r.sent&&voting&&<div className="og-row">{r.players.filter(p=>p.alive&&(!roleGame||p.id!==r.me||(r.phase==="night"&&r.secret==="Doctor"))).map(p=><button className="btn btn-white" key={p.id} disabled={busy} onClick={()=>act("respond",p.id)}>{p.name}</button>)}</div>}
    {r.mode==="truths"&&r.phase==="write"&&actor&&<form onSubmit={e=>{e.preventDefault();void act("respond",JSON.stringify({options:statements,lie}));}}>
      {statements.map((s,i)=><label key={i}>Statement {i+1}<input required maxLength={70} value={s} onChange={e=>setStatements(prev=>prev.map((v,j)=>j===i?e.target.value:v))}/></label>)}
      <label>Which is your lie?<select value={lie} onChange={e=>setLie(e.target.value)}>{["1","2","3"].map(v=><option key={v}>{v}</option>)}</select></label><button disabled={busy} className="btn btn-sun">Send statements</button></form>}
    {r.options&&(r.mode==="truths"&&actor?<ol>{r.options.map((v,i)=><li key={i}>{v}</li>)}</ol>:
      !r.sent&&alive&&<div className="og-row">{r.options.map((v,i)=><button key={i} onClick={()=>act("respond",r.mode==="truths"?String(i+1):v)} className="btn btn-white" disabled={busy}>{v}</button>)}</div>)}
    {canText&&<form onSubmit={async e=>{e.preventDefault();if(await act("respond",answer))setAnswer("");}}><label>{guessing?"Your guess":r.mode==="story"?"Your next line":"Your answer"}<input required maxLength={240} value={answer} onChange={e=>setAnswer(e.target.value)}/></label>
      <div className="og-row"><button className="btn btn-sun" disabled={busy}>Submit {guessing?"guess":"answer"}</button>{["table","turn"].includes(r.mode)&&<button type="button" className="pill" disabled={busy} onClick={()=>act("respond","Pass")}>Pass</button>}</div></form>}
    {canChat&&<><h3>{r.mode==="pairs"?"Partner conversation":"Room conversation"}</h3>
      <ol className="og-lines" aria-live="polite">{r.lines.map(l=><li key={l.id}><b>{l.name}</b> {l.text}</li>)}</ol>
      <form onSubmit={async e=>{e.preventDefault();if(await act("message",line))setLine("");}}><label>Message<input required value={line} maxLength={240} onChange={e=>setLine(e.target.value)}/></label><button className="btn btn-white" disabled={busy||!line.trim()}>Send message</button></form></>}
    {r.host===r.me&&["guess","head","clue","turn","pairs"].includes(r.mode)&&<button className="pill" disabled={busy} onClick={()=>act("reveal")}>{guessing?"Reveal answer":"Finish round"}</button>}
    {deadline!==null&&now>=deadline&&<button className="pill" disabled={busy} onClick={()=>act("timeout")}>Show round result</button>}
  </>;
}
