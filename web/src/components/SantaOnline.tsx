"use client";
import "./games.css";
// Secret Santa, online: a logged-in host creates a game, friends join with a code on their own phones,
// the database draws and decides who may see which pair (see lib/santa.ts). The one-phone game stays
// in GamePage.tsx, untouched.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { useApp } from "./AppProvider";
import { useGameExitGuard } from "./useGameExitGuard";
import { compressImage } from "@/lib/imageCompress";
import { SANTA_THEMES } from "@/lib/games";
import {
  CATS, VIDEO_MAX_MB, type SantaData, type SantaGame, type SantaHistoryPair, type SantaJoinRequest, type SantaMedia, type SantaPair, type SantaPlayer, type SantaVote, type VoteCat,
  addPost, createGame, deleteGame, errText, joinGame, loadGame, myGames, removePost, roundHistory, rpc, toLocalInput,
} from "@/lib/santa";

type Data = SantaData;

export default function SantaOnline() {
  const auth = useAuth();
  const params = useSearchParams();
  const gameId = params.get("game");
  const code = params.get("code");

  if (!auth.ready) return <div className="wrap santa" data-ui-polish="santa-lobby"><OnlineRules /><div className="skeleton" style={{ minHeight: 240 }} /></div>;
  if (!auth.session || !auth.client) {
    const back = `/santa/${gameId ? `?game=${gameId}` : code ? `?code=${encodeURIComponent(code)}` : ""}`;
    return (
      <div className="wrap santa" data-ui-polish="santa-lobby"><OnlineRules />
        <SantaHead title="Secret Santa," accent="online." line="Everyone plays on their own phone. Log in to host or join a game." />
        <div className="santa-card">
          <p>Your recipient stays private from other players until the reveal. The host can see every pair.</p>
          <Link className="btn btn-sun" href="/login/" onClick={() => auth.rememberNext(back)}>Log in to continue</Link>
          <p className="fine">Just want one phone for everyone? <Link href="/games/secret-santa/" style={{ textDecoration: "underline" }}>Play the one-phone version</Link>.</p>
        </div>
      </div>
    );
  }
  if (gameId) return <GameView key={JSON.stringify([gameId, auth.session.user.id, auth.me?.id])} id={gameId} />;
  return <Lobby key={JSON.stringify([auth.session.user.id, auth.me?.id])} code={code} />;
}

function OnlineRules() {
  return <details className="acc gm-how"><summary>How to play · online Secret Santa rules</summary><div className="acc-body">
    <h3>How to play</h3><ol><li>Log in, create a room and share its six-character code. Each friend joins from their own account.</li><li>Agree on a budget, theme and gift date. The host draws once at least three players have joined.</li><li>Show your own recipient privately and hide the screen afterwards. Nobody draws themselves.</li><li>At the reveal time, the server unlocks all pairs. Afterwards, share gift photos or videos and vote.</li></ol>
    <h3>Rules</h3><ul><li>Only the host controls the draw, joining window, departures and new rounds. Leaving the draw does not transfer hosting: the host can return through Your games to manage the room.</li><li>A late join needs host approval. Adding someone to the current draw changes everyone’s assignment; queuing them preserves this round.</li><li>The host can see every pair before reveal. Other players see only their own recipient.</li><li>One vote per category; you may change it but cannot vote for your own post.</li></ul>
    <h3>Do</h3><ul><li>Use your own account, keep your code within the group and respect the agreed budget.</li><li>Reconnect with the same account and room link after a connection drop.</li><li>Ask permission before uploading someone’s photo or video.</li></ul>
    <h3>Don’t</h3><ul><li>Don’t share assignments early or redraw without telling everyone.</li><li>Don’t use another person’s account or upload personal contact details.</li><li>Don’t assume an action completed after a network error; reconnect and check the room before repeating it.</li></ul>
  </div></details>;
}

function SantaHead({ title, accent, line }: { title: string; accent: string; line: string }) {
  return <section className="santa-head"><span className="eyebrow">Secret Santa</span><h1>{title} <span className="serif">{accent}</span></h1><p>{line}</p></section>;
}

/* ---------------- start: host a game, join with a code, your games ---------------- */
function Lobby({ code }: { code: string | null }) {
  const auth = useAuth(); const sb = auth.client!; const { toast } = useApp(); const router = useRouter();
  const [games, setGames] = useState<SantaGame[] | null>(null);
  const [name, setName] = useState(auth.me?.display_name ?? "");
  const [joinCode, setJoinCode] = useState(code ?? "");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const actionLock = useRef(false); const createdCode = useRef<string | null>(null);
  const [gamesError, setGamesError] = useState(false);
  const tomorrow8 = useMemo(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(20, 0, 0, 0); return d; }, []);
  const [f, setF] = useState({ title: "", budget: "", theme: "", reveal: toLocalInput(tomorrow8), play: true });
  const listVersion = useRef(0);
  const loadGames = useCallback(async () => { const version = ++listVersion.current; setGamesError(false); try { const list = await myGames(sb); if (version === listVersion.current) setGames(list); } catch { if (version === listVersion.current) setGamesError(true); } }, [sb]);
  useEffect(() => { void loadGames(); return () => { ++listVersion.current; }; }, [loadGames]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || actionLock.current) return; setErr("");
    const at = new Date(f.reveal);
    if (!f.title.trim()) return setErr("Give the game a name.");
    if (isNaN(at.getTime())) return setErr("Pick the reveal date and time.");
    if (f.play && !name.trim()) return setErr("Type your name for the draw.");
    actionLock.current = true; setBusy(true);
    try {
      const c = createdCode.current ?? await createGame(sb, { title: f.title, budget: f.budget, theme: f.theme, revealAt: at, play: f.play, name });
      createdCode.current = c;
      const id = await joinOrFind(c);
      toast("Game created. Share the code with your friends.");
      router.push(`/santa/?game=${id}`);
    } catch (x) { setErr(createdCode.current ? `Game created. Code: ${createdCode.current}. Retry opening it; a new game won’t be created.` : errText(x)); setBusy(false); }
    finally { actionLock.current = false; }
  };
  // the host who does not play cannot "join"; find the new game in their list instead
  const joinOrFind = async (c: string) => {
    const list = await myGames(sb); const g = list.find((x) => x.code === c);
    if (!g) throw new Error("Game created, but it did not load. Refresh the page.");
    return g.id;
  };
  const join = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || actionLock.current) return; setErr("");
    if (!/^[A-Za-z0-9]{6}$/.test(joinCode.trim())) return setErr("The code has 6 letters and numbers.");
    if (!name.trim()) return setErr("Type your name for the draw.");
    actionLock.current = true; setBusy(true);
    try { const id = await joinGame(sb, joinCode.trim(), name); router.push(`/santa/?game=${id}`); }
    catch (x) { setErr(errText(x)); setBusy(false); }
    finally { actionLock.current = false; }
  };

  return (
    <div className="wrap santa" data-ui-polish="santa-lobby"><OnlineRules />
      <SantaHead title="Secret Santa," accent="online." line="Everyone plays on their own phone. Santas stay secret until the reveal time you pick." />
      {err && <p className="santa-err" role="alert">{err}</p>}
      <div className="santa-grid">
        <form className="santa-card" onSubmit={join}>
          <h2>{code ? "You’re invited" : "Join a game"}</h2>
          <label className="santa-field"><span>Game code</span><input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={6} autoCapitalize="characters" placeholder="ABC234" inputMode="text" /></label>
          <label className="santa-field"><span>Your name in the draw</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} /></label>
          <button className="btn btn-sun" type="submit" disabled={busy}>Join</button>
        </form>
        {!code && (
          <form className="santa-card" onSubmit={create}>
            <h2>Host a game</h2>
            <label className="santa-field"><span>Game name</span><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={60} placeholder="Office Santa 2026" /></label>
            <label className="santa-field"><span>Reveal Santas on</span><input type="datetime-local" value={f.reveal} min={toLocalInput(new Date(Date.now() + 15 * 6e4))} onChange={(e) => setF({ ...f, reveal: e.target.value })} /></label>
            <p className="fine">Until then everyone sees only who they gift. The countdown is shown to all.</p>
            <label className="santa-field"><span>Budget <small>(optional)</small></span><input value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} maxLength={30} placeholder="₹500" /></label>
            <label className="santa-field"><span>Gift theme <small>(optional)</small></span>
              <select value={f.theme} onChange={(e) => setF({ ...f, theme: e.target.value })}><option value="">No theme</option>{SANTA_THEMES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
            <label className="santa-check"><input type="checkbox" checked={f.play} onChange={(e) => setF({ ...f, play: e.target.checked })} /><span>I&apos;m playing too (put me in the draw)</span></label>
            {f.play && <label className="santa-field"><span>Your name in the draw</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} /></label>}
            <button className="btn btn-ink" type="submit" disabled={busy}>{createdCode.current ? "Open created game" : "Create game"}</button>
          </form>
        )}
      </div>
      {gamesError && <p className="santa-err" role="alert">Couldn’t load your games. <button type="button" onClick={loadGames}>Retry</button></p>}
      {!!games?.length && (
        <section className="santa-mine">
          <h2>Your games</h2>
          {games.map((g) => (
            <Link key={g.id} href={`/santa/?game=${g.id}`} className="santa-row">
              <b>{g.title}</b><small>{g.code} · {g.drawn_at ? (Date.now() >= +new Date(g.reveal_at) ? "Revealed" : "Drawn") : "Waiting for players"}</small>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

/* ---------------- one game ---------------- */
function useNow(ms = 1000) { const [n, setN] = useState(() => performance.now()); useEffect(() => { const t = setInterval(() => setN(performance.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

function GameView({ id }: { id: string }) {
  const auth = useAuth(); const sb = auth.client!; const { toast, confirm, showPlanReaction } = useApp(); const router = useRouter();
  const meId = auth.me?.id ?? ""; const authId = auth.session?.user.id ?? "";
  const [d, setD] = useState<Data | null>(null); const [err, setErr] = useState("");
  const [joinMinutes, setJoinMinutes] = useState(10); const [nextReveal, setNextReveal] = useState(() => toLocalInput(new Date(Date.now() + 24 * 36e5)));
  const localNow = useNow();
  const now = d?.room?.server_now ? new Date(d.room.server_now).getTime() + Math.max(0, localNow - d.receivedAt) : Date.now();
  const loadVersion = useRef(0);
  const actionPending = useRef(false);
  const [onlineState,setOnlineState]=useState(true);
  useEffect(()=>{const update=()=>setOnlineState(navigator.onLine);update();window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);}},[]);
  const load = useCallback(async () => { const version = ++loadVersion.current; try { const data = await loadGame(sb, id, authId); if (version === loadVersion.current) { setD(data); setErr(""); } } catch (x) { if (version === loadVersion.current) setErr(errText(x)); } }, [sb, id, authId]);
  const participating = !!d?.players.some(p => p.user_id === meId && p.status === "active");
  const playing = !!d?.players.some((p) => p.user_id === meId && p.status === "active" && (p.joined_round ?? 1) <= (d.game?.current_round ?? 1));
  useEffect(() => { const refresh = () => { if (!document.hidden && navigator.onLine) void load(); }; refresh(); const t = setInterval(refresh, 30000); window.addEventListener("online", refresh); document.addEventListener("visibilitychange", refresh); return () => { clearInterval(t); ++loadVersion.current; window.removeEventListener("online", refresh); document.removeEventListener("visibilitychange", refresh); }; }, [load]);
  useEffect(() => {
    if (!sb) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { if (!document.hidden) load(); }, 180); };
    const channel = sb.channel(`santa-room-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "santa_games", filter: `id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "santa_players", filter: `game_id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "santa_join_requests", filter: `game_id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "santa_media", filter: `game_id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "santa_votes", filter: `game_id=eq.${id}` }, refresh)
      .subscribe();
    return () => { if (timer) clearTimeout(timer); sb.removeChannel(channel); };
  }, [sb, id, load]);
  useEffect(() => {
    if (!participating) return;
    const beat = () => { if (!document.hidden && navigator.onLine) void Promise.resolve(sb.rpc("santa_heartbeat", { p_game: id })).catch(() => {}); };
    beat(); const t = setInterval(beat, 25000);
    document.addEventListener("visibilitychange", beat); window.addEventListener("online", beat);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", beat); window.removeEventListener("online", beat); };
  }, [participating, sb, id]);
  const game = d?.game;
  const revealAt = game ? +new Date(game.reveal_at) : 0;
  // The phone clock only drives the countdown digits. "Revealed" also needs proof from the database:
  // a player only receives other people's pairs once the database has revealed them.
  const clockSaysRevealed = !!game?.drawn_at && now >= revealAt;
  const revealed = !!d?.revealed;   // from santa_status: the database decides, never this phone
  const waitingForDb = clockSaysRevealed && !revealed;
  useEffect(() => { if (!waitingForDb) return; void load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [waitingForDb, load]);
  // the moment the countdown ends, ask the database again (it decides, not this phone's clock)
  const wasRevealed = useRef(revealed);
  useEffect(() => { if (revealed && !wasRevealed.current) load(); wasRevealed.current = revealed; }, [revealed, load]);

  useGameExitGuard(!!game?.drawn_at && !game.deleting && !revealed && (playing || game.host_id === meId), true);

  if (err && !d) return <div className="wrap santa"><OnlineRules /><p className="santa-err" role="alert">{err}</p><button type="button" className="btn btn-sun" onClick={load}>Retry</button> <Link className="btn btn-white" href="/santa/">Back</Link></div>;
  if (!d) return <div className="wrap santa"><OnlineRules /><div className="skeleton" style={{ minHeight: 320 }} /></div>;
  if (!game) return (
    <div className="wrap santa"><OnlineRules /><SantaHead title="Game not" accent="found." line="This room may have been deleted, or your account does not have access. Check the invite code with your host." /><Link className="btn btn-sun" href="/santa/">Join with a code</Link></div>
  );

  const isHost = game.host_id === meId;
  const nameOf = (uid: string) => d.players.find((p) => p.user_id === uid)?.name ?? "Someone";
  const myPair = d.pairs.find((p) => p.giver_id === meId);
  const mySanta = d.pairs.find((p) => p.receiver_id === meId);
  const currentRound = game.current_round ?? 1;
  const currentPlayers = d.players.filter((p) => p.joined_round <= currentRound);
  const activePlayers = currentPlayers.filter((p) => p.status === "active");
  const disconnected = activePlayers.filter((p) => now - new Date(p.last_seen_at).getTime() > 75000);
  const online = activePlayers.length - disconnected.length;
  const revision = game.assignment_revision ?? 1;
  const fresh = onlineState && !err && localNow - d.receivedAt < 90000;
  const windowRemaining = d.room?.join_open && d.room.join_until ? Math.max(0, Math.ceil((new Date(d.room.join_until).getTime()-now)/1000)) : 0;
  const pendingRequests = windowRemaining > 0 ? d.requests.filter((r) => r.status === "pending") : [];
  const myRequest = d.requests.find((r) => r.user_id === meId);
  const rawRequestStatus = d.room?.my_request_status ?? myRequest?.status;
  const myRequestStatus = rawRequestStatus === "pending" && windowRemaining <= 0 ? "rejected" : rawRequestStatus;
  const presence = (p: SantaPlayer) => p.status === "removed" ? "Removed" : p.status === "left" ? "Left" : now - new Date(p.last_seen_at).getTime() > 75000 ? "Disconnected" : "Active";
  const run = async (fn: () => Promise<void>, ok?: string, reload = true) => { if (actionPending.current) return false; actionPending.current = true; try { await fn(); if (ok) toast(ok); if (reload) await load(); return true; } catch (x) { toast(errText(x)); await load(); return false; } finally { actionPending.current = false; } };
  const decideJoin = async (r: SantaJoinRequest, decision: "current" | "next" | "reject") => {
    if (decision === "current" && !await confirm({ title: "Add them to this draw?", body: "Everyone’s current assignments will be re-shuffled. The host is confirming this change.", ok: "Re-shuffle this draw", cancel: "Keep current draw", icon: "🎲" })) return;
    await run(() => rpc(sb, "santa_decide_join", { p_game: game.id, p_user: r.user_id, p_decision: decision }), decision === "current" ? "Added to this draw and assignments re-shuffled" : decision === "next" ? "Queued for the next round" : "Join request declined");
  };
  const openWindow = () => run(() => rpc(sb, "santa_join_window", { p_game: game.id, p_open: true, p_minutes: joinMinutes }), `Joining open for ${joinMinutes} minutes`);
  const closeWindow = () => run(() => rpc(sb, "santa_join_window", { p_game: game.id, p_open: false, p_minutes: joinMinutes }), "Joining closed. Pending requests declined.");
  const handleDeparture = async (p: SantaPlayer, action: "keep" | "skip" | "redraw") => {
    const copy = action === "keep" ? "Keep this participant’s current assignment unchanged?" : action === "skip" ? "Remove their assignment and connect the person who was gifting them to their recipient. Other assignments stay unchanged." : "Re-shuffle every active participant’s assignment?";
    if (!await confirm({ title: "Confirm draw change", body: copy, ok: "Confirm", cancel: "Go back", icon: "🎁" })) return;
    await run(() => rpc(sb, "santa_handle_departure", { p_game: game.id, p_user: p.user_id, p_action: action }), action === "redraw" ? "Active players re-shuffled" : action === "skip" ? "Participant skipped" : "Assignment kept");
  };
  const startNextRound = async () => {
    const at = new Date(nextReveal);
    if (isNaN(at.getTime())) { toast("Choose a valid reveal date and time"); return; }
    if (!await confirm({ title: "Start the next round?", body: "The eligible active players will get new assignments. The previous round stays unchanged.", ok: "Draw next round", cancel: "Not yet", icon: "🎲" })) return;
    await run(() => rpc(sb, "santa_start_next_round", { p_game: game.id, p_reveal_at: at.toISOString() }), "Next round drawn");
  };
  const link = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname.replace(/santa\/?$/, "santa/")}?code=${game.code}` : "";
  const share = async () => {
    const text = `Join my Secret Santa "${game.title}" on minglos. Code: ${game.code}`;
    try { if (navigator.share) await navigator.share({ title: "Secret Santa", text, url: link }); else { await navigator.clipboard.writeText(`${text} ${link}`); toast("Invite link copied"); } } catch (error) { if ((error as Error)?.name !== "AbortError") toast(`Couldn’t share. Copy the game code: ${game.code}`); }
  };

  return (
    <div className="wrap santa"><OnlineRules />
      <Link className="btn btn-white btn-sm back-btn" href="/santa/">‹ Your games</Link>
      <SantaHead title={game.title} accent={isHost ? "(you host)" : ""} line={[game.budget && `Budget ${game.budget}`, game.theme && `Theme: ${game.theme}`].filter(Boolean).join(" · ") || "Secret Santa"} />

      {err && <p className="santa-err" role="alert">{err} <button type="button" onClick={load}>Retry</button></p>}
      <Countdown revealAt={revealAt} now={now} drawn={!!game.drawn_at} revealed={revealed} />
      {!fresh && <p className="santa-err" role="status">Room connection is unavailable. Reconnect to see current assignments. <button type="button" onClick={load}>Retry</button></p>}
      {game.deleting && <p role="status" className="santa-err">This room is being deleted. {isHost ? "Resume deletion in Host settings to finish cleaning up its files." : "The host is removing this room. New uploads are unavailable."}</p>}
      {game.drawn_at && !game.deleting && (isHost || playing) && <section className="santa-card santa-invite"><div className="santa-code"><span>Invite code</span><b>{game.code}</b><button className="btn btn-white btn-sm" type="button" onClick={share}>Share invite</button></div><p className="fine">{d.room?.join_open && windowRemaining > 0 ? "Joining is open; the host approves each request." : "The host must open joining before new players can request access."}</p></section>}
      {!revealed && game.drawn_at && (playing || isHost) && revision > 1 && <section className="santa-card santa-assignment-notice" role="status"><b>Assignments updated · revision {revision}</b><p>Someone joined or left, or the host changed the draw. Check your recipient again before buying a gift.</p></section>}
      {game.draw_needs_repair && !revealed && <p className="santa-err" role="status">The draw needs repair after an account was removed. {isHost ? "Open joining and accept enough players into this draw to repair assignments, or repair once at least three active players are present." : "Wait for the host to repair the draw before gifting."}</p>}

      {game.drawn_at && !playing && !isHost && <section className="santa-card santa-late-state" role="status">
        {myRequestStatus === "pending" ? <><span className="eyebrow">Request sent</span><h2>The host has your request.</h2><p>We’ll update this room as soon as they decide.</p></>
          : myRequestStatus === "queued_next" ? <><span className="eyebrow">Next round</span><h2>You’re in for the next round.</h2><p>Your name won’t change the assignments in progress.</p></>
          : myRequestStatus === "rejected" ? <><span className="eyebrow">Joining closed</span><h2>This draw is closed to new players.</h2><p>Ask the host to open a new joining window, or wait for another round.</p><Link className="btn btn-white btn-sm" href={`/santa/?code=${encodeURIComponent(game.code)}`}>Request again</Link></>
          : <><span className="eyebrow">Draw in progress</span><h2>Ask the host to join.</h2><p>They control the joining window and decide whether you join this draw or the next one.</p></>}
      </section>}

      {!game.drawn_at && (
        <section className="santa-card">
          <div className="santa-code"><span>Game code</span><b>{game.code}</b><button className="btn btn-white btn-sm" type="button" onClick={share}>Share invite</button></div>
          <h2>{activePlayers.length} {activePlayers.length === 1 ? "player" : "players"} joined</h2>
          <ul className="santa-players">
            {currentPlayers.map((p) => (
              <li key={p.user_id}><span>{p.name}{p.user_id === game.host_id ? " · host" : ""}{p.user_id === meId ? " (you)" : ""} <i className={`santa-presence ${presence(p).toLowerCase()}`}>{presence(p)}</i></span>
                {(isHost || p.user_id === meId) && <button type="button" className="santa-x" aria-label={`Remove ${p.name}`} onClick={async () => { const leaving = p.user_id === meId && !isHost; if (await run(() => rpc(sb, "santa_leave", { p_game: game.id, p_user: p.user_id }), leaving ? "You left the game" : `${p.name} removed`, !leaving) && leaving) router.push("/santa/"); }}>✕</button>}
              </li>
            ))}
          </ul>
          {isHost ? (
            <button className="btn btn-sun" type="button" disabled={activePlayers.length < 3} onClick={() => run(() => rpc(sb, "santa_draw", { p_game: game.id }), "Names drawn. Everyone can see their person now.")}>
              {activePlayers.length < 3 ? `Need ${3 - activePlayers.length} more to draw` : `Draw names for ${activePlayers.length}`}
            </button>
          ) : <p className="fine">The host draws names once everyone has joined.</p>}
        </section>
      )}

      {game.drawn_at && fresh && !game.deleting && playing && myPair && !game.draw_needs_repair && <MyPerson key={`${game.current_round}-${revision}-${myPair?.receiver_id}`} name={nameOf(myPair.receiver_id)} santa={revealed && mySanta ? nameOf(mySanta.giver_id) : null} budget={game.budget} theme={game.theme} />}

      {game.drawn_at && fresh && !game.deleting && (isHost || (revealed && playing)) && (
        <section className="santa-card">
          <h2>{revealed ? "Who was whose Santa" : "All Santas (only you, the host, can see this)"}</h2>
          <AllPairs key={`${currentRound}-${revision}`} pairs={d.pairs} nameOf={nameOf} hidden={!revealed} />
        </section>
      )}

      {game.drawn_at && isHost && !game.deleting && <section className="santa-card santa-room-panel">
        <div className="santa-room-title"><div><span className="eyebrow">Host controls</span><h2>Room status</h2></div><span className={`santa-room-pill ${d.room?.draw_status ?? ""}`}>{d.room?.draw_status === "not_started" ? "Not started" : d.room?.draw_status === "completed" ? "Completed" : "In progress"}</span></div>
        <div className="santa-room-metrics">
          <div><b>{d.players.length}</b><small>Total players</small></div><div><b>{online}</b><small>Active</small></div><div><b>{pendingRequests.length}</b><small>Join requests</small></div><div><b>{disconnected.length}</b><small>Disconnected</small></div>
        </div>
        <div className={`santa-window-status ${windowRemaining > 0 ? "open" : ""}`}><span className="santa-live-dot" /> Joining window {windowRemaining > 0 ? "Open" : "Closed"}{windowRemaining > 0 ? <small>{Math.floor(windowRemaining / 60)}:{String(windowRemaining % 60).padStart(2, "0")} remaining</small> : null}</div>
        {d.room?.draw_status === "in_progress" && <div className="santa-window-actions">
          <label className="santa-field"><span>Window length</span><select value={joinMinutes} onChange={(e) => setJoinMinutes(Number(e.target.value))}>{[5,10,15,30].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label>
          <button className="btn btn-sun btn-sm" type="button" disabled={windowRemaining > 0} onClick={openWindow}>Open joining</button>
          {(d.room?.join_open || pendingRequests.length > 0) && <button className="btn btn-white btn-sm" type="button" onClick={closeWindow}>Close &amp; decline pending</button>}
        </div>}
        {pendingRequests.length > 0 && <div className="santa-requests"><h3>Late join requests</h3>
          {pendingRequests.map((r) => <div className="santa-request" key={r.user_id}><span><b>{r.name}</b><small>Requested {new Date(r.requested_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</small></span>
            <div><button className="btn btn-sun btn-sm" type="button" disabled={windowRemaining <= 0} onClick={() => decideJoin(r, "current")}>Add to this draw</button><button className="btn btn-white btn-sm" type="button" disabled={windowRemaining <= 0} onClick={() => decideJoin(r, "next")}>Next round</button><button className="linkish" type="button" onClick={() => decideJoin(r, "reject")}>Decline</button></div>
          </div>)}
        </div>}
        <div className="santa-roster"><h3>Participants</h3><ul className="santa-players">{d.players.map((p) => {
          const state = p.joined_round > currentRound ? "Next round" : presence(p);
          const assigned = d.pairs.some((pair) => pair.giver_id === p.user_id || pair.receiver_id === p.user_id);
          return <li key={p.user_id}><span>{p.name}{p.user_id === game.host_id ? " · host" : ""}{p.user_id === meId ? " (you)" : ""} <i className={`santa-presence ${state.toLowerCase().replace(/\s/g, "-")}`}>{state}</i></span>
            <span className="santa-roster-actions">{p.status === "active" && p.user_id !== meId && <button className="linkish" type="button" onClick={async () => { if (await confirm({ title: `Remove ${p.name}?`, body: "Their draw assignment will stay unchanged until you choose how to handle it.", ok: "Remove", cancel: "Keep player", danger: true })) await run(() => rpc(sb, "santa_leave", { p_game: game.id, p_user: p.user_id }), `${p.name} removed`); }}>Remove</button>}
              {p.status === "removed" && <button className="linkish" type="button" onClick={() => run(() => rpc(sb, "santa_allow_rejoin", { p_game: game.id, p_user: p.user_id }), `${p.name} may request to rejoin`)}>Allow rejoin</button>}
              {!revealed && p.status !== "active" && assigned && <><button className="linkish" type="button" onClick={() => handleDeparture(p, "keep")}>Keep assignment</button><button className="linkish" type="button" onClick={() => handleDeparture(p, "skip")}>Skip</button><button className="linkish" type="button" onClick={() => handleDeparture(p, "redraw")}>Re-shuffle</button></>}
            </span></li>;
        })}</ul></div>

        {game.draw_needs_repair && !revealed && <button className="btn btn-sun btn-sm" type="button" disabled={activePlayers.length < 3 || !fresh} onClick={async()=>{if(await confirm({title:"Repair this draw?",body:"All active players will receive new assignments.",ok:"Repair draw",cancel:"Cancel"})) await run(()=>rpc(sb,"santa_repair_draw",{p_game:game.id}),"Draw repaired");}}>Repair draw</button>}
        {revealed && <div className="santa-next-round"><h3>Start a new round</h3><label className="santa-field"><span>Next reveal date and time</span><input type="datetime-local" min={toLocalInput(new Date(Date.now() + 10 * 60e3))} value={nextReveal} onChange={(e) => setNextReveal(e.target.value)} /></label><button className="btn btn-ink btn-sm" type="button" onClick={startNextRound}>Draw round {currentRound + 1}</button></div>}
      </section>}

      {!revealed && participating && <section className="santa-card"><button type="button" className="btn btn-white btn-sm" onClick={async () => { if (await confirm({ title: "Leave this room?", body: isHost ? "You’ll leave the draw but remain the room host. Return through Your games to manage assignments." : "Your draw assignment stays unchanged until the host handles your departure.", ok: "Leave room", cancel: "Stay", danger: true })) { if (await run(() => rpc(sb, "santa_leave", { p_game: game.id }), undefined, false)) { router.push("/santa/"); showPlanReaction({ kind: "santa-left", isHost }); } } }}>Leave room</button></section>}

      {revealed && fresh && (playing || isHost) && !game.deleting && <GiftWall d={d} meId={meId} authId={authId} isHost={isHost} playing={playing} nameOf={nameOf} reload={load} />}

      {currentRound > 1 && fresh && !game.deleting && (playing || isHost) && <RoundHistory key={currentRound} sb={sb} gameId={game.id} nameOf={nameOf} />}
      {isHost && (
        <section className="santa-card santa-host">
          <h2>Host settings</h2>
          {!revealed && !game.deleting && <RevealEditor current={game.reveal_at} onSave={(at) => run(() => rpc(sb, "santa_set_reveal", { p_game: game.id, p_reveal_at: at.toISOString() }), "Reveal time changed")} />}
          <DeleteGame deleting={!!game.deleting} onDelete={async () => { if (await run(() => deleteGame(sb, game.id), "Game deleted", false)) router.push("/santa/"); }} />
        </section>
      )}
    </div>
  );
}

function Countdown({ revealAt, now, drawn, revealed }: { revealAt: number; now: number; drawn: boolean; revealed: boolean }) {
  const ms = Math.max(0, revealAt - now);
  const when = new Date(revealAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  if (drawn && revealed) return <div className="santa-count done"><b>Santas revealed</b><span>{when}</span></div>;
  const s = Math.floor(ms / 1000), parts: [number, string][] = [[Math.floor(s / 86400), "days"], [Math.floor(s / 3600) % 24, "hrs"], [Math.floor(s / 60) % 60, "min"], [s % 60, "sec"]];
  return (
    <div className="santa-count" role="timer" aria-label={`Santas revealed ${when}`}>
      <span className="eyebrow">{ms ? "Santas revealed in" : drawn ? "Revealing now…" : "Reveal time reached"}</span>
      <div className="santa-digits">{parts.map(([n, l]) => <span key={l}><b>{String(n).padStart(2, "0")}</b><small>{l}</small></span>)}</div>
      <span>{when}{!drawn && ms === 0 ? " · waiting for the host to draw" : ""}</span>
    </div>
  );
}

function MyPerson({ name, santa, budget, theme }: { name: string; santa: string | null; budget: string | null; theme: string | null }) {
  const [show, setShow] = useState(false);
  useEffect(() => { const off = () => setShow(false); addEventListener("pagehide", off); document.addEventListener("visibilitychange", off); return () => { removeEventListener("pagehide", off); document.removeEventListener("visibilitychange", off); }; }, []);
  return (
    <section className="santa-card santa-me">
      <span className="eyebrow">Only you can see this</span>
      {show ? (
        <div className="santa-open-note"><p>You are the Secret Santa for</p><h2 className="santa-name">{name}</h2><p>Keep this name a secret. Don’t share a screenshot with the group.</p>
          {(budget || theme) && <p className="fine">{[budget && `Budget ${budget}`, theme && `Theme: ${theme}`].filter(Boolean).join(" · ")}</p>}
          <button className="btn btn-white" type="button" onClick={() => setShow(false)}>Hide</button></div>
      ) : <button className="btn btn-ink" type="button" onClick={() => setShow(true)}>Show who I gift</button>}
      <p className="santa-mysanta">{santa ? <>Your Santa was <b>{santa}</b></> : "Who your Santa is stays secret until the reveal."}</p>
    </section>
  );
}

function AllPairs({ pairs, nameOf, hidden }: { pairs: SantaPair[]; nameOf: (u: string) => string; hidden: boolean }) {
  const [show, setShow] = useState(!hidden);
  useEffect(() => { if (!hidden) setShow(true); }, [hidden]);
  useEffect(() => { const hide = () => { if (hidden && document.hidden) setShow(false); }; document.addEventListener("visibilitychange", hide); return () => document.removeEventListener("visibilitychange", hide); }, [hidden]);
  if (!show) return <button className="btn btn-white" type="button" onClick={() => setShow(true)}>Show all {pairs.length} pairs</button>;
  return (
    <>
      <ul className="santa-pairs">{pairs.map((p) => <li key={p.giver_id}><b>{nameOf(p.giver_id)}</b><span aria-hidden="true">→</span><span className="sr">gifts</span><b>{nameOf(p.receiver_id)}</b></li>)}</ul>
      {hidden && <button className="btn btn-white btn-sm" type="button" onClick={() => setShow(false)}>Hide</button>}
    </>
  );
}

function RoundHistory({ sb, gameId, nameOf }: { sb: NonNullable<ReturnType<typeof useAuth>["client"]>; gameId: string; nameOf: (id: string) => string }) {
  const [history, setHistory] = useState<SantaHistoryPair[] | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); setError(""); try { setHistory(await roundHistory(sb, gameId)); } catch (e) { setError(errText(e)); } finally { setBusy(false); } };
  const rounds = [...new Set(history?.map(p => p.round_no) ?? [])];
  return <section className="santa-card"><h2>Previous rounds</h2><p className="fine">Completed pairings from rounds you were allowed to see.</p>
    {history === null && <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={load}>{busy ? "Loading…" : error ? "Retry history" : "Show previous rounds"}</button>}
    {error && <p role="alert" className="santa-err">{error}</p>}
    {history && !rounds.length && <p className="fine">No previous rounds available for your account.</p>}
    {rounds.map(round => <details key={round} className="acc"><summary>Round {round}</summary><div className="acc-body"><AllPairs pairs={history!.filter(p=>p.round_no===round)} nameOf={nameOf} hidden={false}/></div></details>)}
  </section>;
}

function RevealEditor({ current, onSave }: { current: string; onSave: (d: Date) => void }) {
  const [v, setV] = useState(toLocalInput(new Date(current)));
  useEffect(() => setV(toLocalInput(new Date(current))), [current]);
  return (
    <form className="santa-inline" onSubmit={(e) => { e.preventDefault(); const at = new Date(v); if (!isNaN(at.getTime())) onSave(at); }}>
      <label className="santa-field"><span>Reveal Santas on</span><input type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} /></label>
      <button className="btn btn-white" type="submit">Save time</button>
    </form>
  );
}

function DeleteGame({ onDelete, deleting }: { onDelete: () => void; deleting: boolean }) {
  const [sure, setSure] = useState(false);
  return sure || deleting ? (
    <div className="santa-inline"><span>{deleting ? "Finish deleting this room and any remaining files." : "Delete the game, every pair, photo, video and vote? This cannot be undone."}</span>
      {!deleting && <button className="btn btn-white" type="button" onClick={() => setSure(false)}>Keep it</button>}<button className="btn btn-pink" type="button" onClick={onDelete}>Delete for everyone</button></div>
  ) : <button className="santa-del" type="button" onClick={() => setSure(true)}>Delete this game</button>;
}

/* ---------------- after the reveal: gift opening posts, votes, leaderboard ---------------- */
function GiftWall({ d, meId, authId, isHost, playing, nameOf, reload }: { d: Data; meId: string; authId: string; isHost: boolean; playing: boolean; nameOf: (u: string) => string; reload: () => Promise<void> }) {
  const auth = useAuth(); const sb = auth.client!; const { toast } = useApp();
  const game = d.game!;
  const [caption, setCaption] = useState(""); const [busy, setBusy] = useState(false);
  const uploadLock = useRef(false);
  const [voteBusy, setVoteBusy] = useState(false);
  const voteLock = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const santaOf = (uid: string) => { const p = d.pairs.find((x) => x.receiver_id === uid); return p ? nameOf(p.giver_id) : null; };
  const myVote = (c: VoteCat) => d.votes.find((v) => v.voter_id === meId && v.category === c)?.media_id;
  const count = (c: VoteCat, m: number) => d.votes.filter((v) => v.category === c && v.media_id === m).length;

  const upload = async (file: File | undefined) => {
    if (!file || uploadLock.current) return;
    uploadLock.current=true;setBusy(true);
    try {
      if (file.type.startsWith("video/")) {
        if (file.size > VIDEO_MAX_MB * 1024 * 1024) throw new Error(`Videos can be up to ${VIDEO_MAX_MB} MB. Trim it and try again.`);
        if (!["video/mp4", "video/quicktime", "video/webm"].includes(file.type)) throw new Error("Use an MP4, MOV or WebM video.");
        await addPost(sb, game.id, authId, meId, game.current_round ?? 1, file, file.type === "video/quicktime" ? "mov" : file.type === "video/webm" ? "webm" : "mp4", "video", caption);
      } else {
        const c = await compressImage(file, "gallery");
        await addPost(sb, game.id, authId, meId, game.current_round ?? 1, c.blob, c.ext, "photo", caption);
      }
      setCaption(""); toast("Posted"); await reload();
    } catch (x) { toast(errText(x)); }
    uploadLock.current=false;setBusy(false); if (fileRef.current) fileRef.current.value = "";
  };
  const vote = async (c: VoteCat, m: number) => { if(voteLock.current)return;voteLock.current=true;setVoteBusy(true);try { await rpc(sb, "santa_vote", { p_game: game.id, p_category: c, p_media: m }); await reload(); } catch (x) { toast(errText(x)); } finally{voteLock.current=false;setVoteBusy(false);} };

  const board = CATS.map(([c, label]) => {
    const ranked = d.media.map((m) => ({ m, n: count(c, m.id) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3);
    return { c, label, ranked };
  });

  return (
    <>
      <section className="santa-card">
        <h2>Gift opening</h2>
        {playing ? (
          <div className="santa-upload">
            <input className="santa-cap" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={140} placeholder="Say something about your gift (optional)" aria-label="Caption" />
            <button type="button" className={`btn btn-sun ${busy ? "is-busy" : ""}`} disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? "Uploading…" : "Add a photo or video"}</button>
            <input ref={fileRef} type="file" accept="image/*,video/mp4,video/quicktime,video/webm" hidden tabIndex={-1} aria-hidden="true" onChange={(e) => upload(e.target.files?.[0])} />
            <p className="fine">Only people in this game can see it. Videos up to {VIDEO_MAX_MB} MB.</p>
          </div>
        ) : <p className="fine">Players post their gift-opening photos and videos here.</p>}
        {!d.media.length ? <p className="santa-empty">No gift photos yet. Be the first.</p> : (
          <div className="santa-posts">
            {d.media.map((m) => {
              const mine = m.user_id === meId; const from = santaOf(m.user_id);
              return (
                <figure key={m.id} className="santa-post">
                  {m.url ? (m.kind === "video"
                    ? <video src={m.url} controls playsInline preload="metadata" />
                    : /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.url} alt={`${nameOf(m.user_id)} opening a gift`} loading="lazy" />)
                    : <div className="santa-missing">File not available</div>}
                  <figcaption>
                    <b>{nameOf(m.user_id)}</b>{from && <small>gift from {from}</small>}
                    {m.caption && <p>{m.caption}</p>}
                    {playing && !mine && (
                      <div className="santa-votes" role="group" aria-label={`Vote for ${nameOf(m.user_id)}'s gift`}>
                        {CATS.map(([c, label]) => <button key={c} type="button" className={`pill ${myVote(c) === m.id ? "on" : ""}`} aria-pressed={myVote(c) === m.id} disabled={voteBusy} onClick={() => vote(c, m.id)}>{label} <small>{count(c, m.id) || ""}</small></button>)}
                      </div>
                    )}
                    {(mine || isHost) && <button type="button" className="santa-del" onClick={async () => { try { await removePost(sb, m); await reload(); } catch (x) { toast(errText(x)); } }}>Delete post</button>}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </section>

      <section className="santa-card">
        <h2>Leaderboard</h2>
        <div className="santa-board">
          {board.map(({ c, label, ranked }) => (
            <div key={c} className="santa-cat">
              <h3>{label}</h3>
              {!ranked.length ? <p className="fine">No votes yet.</p> : (
                <ol>{ranked.map(({ m, n }) => <li key={m.id}><b>{c === "creative" ? (santaOf(m.user_id) ?? nameOf(m.user_id)) : nameOf(m.user_id)}</b><small>{c === "creative" ? `Santa of ${nameOf(m.user_id)}` : m.caption ?? "Gift opening"}</small><span>{n} {n === 1 ? "vote" : "votes"}</span></li>)}</ol>
              )}
            </div>
          ))}
        </div>
        <p className="fine">One vote per category. Tap another post to move your vote. You cannot vote for your own post.</p>
      </section>
    </>
  );
}
