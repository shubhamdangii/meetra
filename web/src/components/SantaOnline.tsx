"use client";
// Secret Santa, online: a logged-in host creates a game, friends join with a code on their own phones,
// the database draws and decides who may see which pair (see lib/santa.ts). The one-phone game stays
// in GamePage.tsx, untouched.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { useApp } from "./AppProvider";
import { compressImage } from "@/lib/imageCompress";
import { SANTA_THEMES } from "@/lib/games";
import {
  CATS, VIDEO_MAX_MB, type SantaGame, type SantaMedia, type SantaPair, type SantaPlayer, type SantaVote, type VoteCat,
  addPost, createGame, deleteGame, errText, joinGame, loadGame, myGames, removePost, rpc, toLocalInput,
} from "@/lib/santa";

type Data = { revealed: boolean; game: SantaGame | null; players: SantaPlayer[]; pairs: SantaPair[]; media: SantaMedia[]; votes: SantaVote[] };

export default function SantaOnline() {
  const auth = useAuth();
  const params = useSearchParams();
  const gameId = params.get("game");
  const code = params.get("code");

  if (!auth.ready) return <div className="wrap santa"><div className="skeleton" style={{ minHeight: 240 }} /></div>;
  if (!auth.session || !auth.client) {
    const back = `/santa/${gameId ? `?game=${gameId}` : code ? `?code=${encodeURIComponent(code)}` : ""}`;
    return (
      <div className="wrap santa">
        <SantaHead title="Secret Santa," accent="online." line="Everyone plays on their own phone. Log in to host or join a game." />
        <div className="santa-card">
          <p>Your name and the person you gift stay private. Only the host sees every pair before the reveal.</p>
          <Link className="btn btn-sun" href="/login/" onClick={() => auth.rememberNext(back)}>Log in to continue</Link>
          <p className="fine">Just want one phone for everyone? <Link href="/game/?id=secret-santa" style={{ textDecoration: "underline" }}>Play the one-phone version</Link>.</p>
        </div>
      </div>
    );
  }
  if (gameId) return <GameView id={gameId} />;
  return <Lobby code={code} />;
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
  const tomorrow8 = useMemo(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(20, 0, 0, 0); return d; }, []);
  const [f, setF] = useState({ title: "", budget: "", theme: "", reveal: toLocalInput(tomorrow8), play: true });
  useEffect(() => { myGames(sb).then(setGames).catch(() => setGames([])); }, [sb]);
  useEffect(() => { if (!name && auth.me?.display_name) setName(auth.me.display_name); }, [auth.me, name]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setErr("");
    const at = new Date(f.reveal);
    if (!f.title.trim()) return setErr("Give the game a name.");
    if (isNaN(at.getTime())) return setErr("Pick the reveal date and time.");
    if (f.play && !name.trim()) return setErr("Type your name for the draw.");
    setBusy(true);
    try {
      const c = await createGame(sb, { title: f.title, budget: f.budget, theme: f.theme, revealAt: at, play: f.play, name });
      const id = await joinOrFind(c);
      toast("Game created. Share the code with your friends.");
      router.push(`/santa/?game=${id}`);
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  // the host who does not play cannot "join"; find the new game in their list instead
  const joinOrFind = async (c: string) => {
    const list = await myGames(sb); const g = list.find((x) => x.code === c);
    if (!g) throw new Error("Game created, but it did not load. Refresh the page.");
    return g.id;
  };
  const join = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setErr("");
    if (!/^[A-Za-z0-9]{6}$/.test(joinCode.trim())) return setErr("The code has 6 letters and numbers.");
    if (!name.trim()) return setErr("Type your name for the draw.");
    setBusy(true);
    try { const id = await joinGame(sb, joinCode.trim(), name); router.push(`/santa/?game=${id}`); }
    catch (x) { setErr(errText(x)); setBusy(false); }
  };

  return (
    <div className="wrap santa">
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
            <button className="btn btn-ink" type="submit" disabled={busy}>Create game</button>
          </form>
        )}
      </div>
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
function useNow(ms = 1000) { const [n, setN] = useState(() => Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

function GameView({ id }: { id: string }) {
  const auth = useAuth(); const sb = auth.client!; const { toast } = useApp(); const router = useRouter();
  const meId = auth.me?.id ?? ""; const authId = auth.session?.user.id ?? "";
  const [d, setD] = useState<Data | null>(null); const [err, setErr] = useState("");
  const now = useNow();
  const load = useCallback(async () => { try { setD(await loadGame(sb, id)); setErr(""); } catch (x) { setErr(errText(x)); } }, [sb, id]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 30000); return () => clearInterval(t); }, [load]);
  const game = d?.game;
  const revealAt = game ? +new Date(game.reveal_at) : 0;
  // The phone clock only drives the countdown digits. "Revealed" also needs proof from the database:
  // a player only receives other people's pairs once the database has revealed them.
  const clockSaysRevealed = !!game?.drawn_at && now >= revealAt;
  const revealed = !!d?.revealed;   // from santa_status: the database decides, never this phone
  const waitingForDb = clockSaysRevealed && !revealed;
  useEffect(() => { if (!waitingForDb) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [waitingForDb, load]);
  // the moment the countdown ends, ask the database again (it decides, not this phone's clock)
  const wasRevealed = useRef(revealed);
  useEffect(() => { if (revealed && !wasRevealed.current) load(); wasRevealed.current = revealed; }, [revealed, load]);

  if (err && !d) return <div className="wrap santa"><p className="santa-err" role="alert">{err}</p><Link className="btn btn-white" href="/santa/">Back</Link></div>;
  if (!d) return <div className="wrap santa"><div className="skeleton" style={{ minHeight: 320 }} /></div>;
  if (!game) return (
    <div className="wrap santa"><SantaHead title="Game not" accent="found." line="It was deleted, or you are not in it. Ask the host for the code." /><Link className="btn btn-sun" href="/santa/">Join with a code</Link></div>
  );

  const isHost = game.host_id === meId;
  const playing = d.players.some((p) => p.user_id === meId);
  const nameOf = (uid: string) => d.players.find((p) => p.user_id === uid)?.name ?? "Someone";
  const myPair = d.pairs.find((p) => p.giver_id === meId);
  const mySanta = d.pairs.find((p) => p.receiver_id === meId);
  const run = async (fn: () => Promise<void>, ok?: string, reload = true) => { try { await fn(); if (ok) toast(ok); if (reload) await load(); return true; } catch (x) { toast(errText(x)); return false; } };
  const link = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname.replace(/santa\/?$/, "santa/")}?code=${game.code}` : "";
  const share = async () => {
    const text = `Join my Secret Santa "${game.title}" on minglos. Code: ${game.code}`;
    try { if (navigator.share) await navigator.share({ title: "Secret Santa", text, url: link }); else { await navigator.clipboard.writeText(`${text} ${link}`); toast("Invite link copied"); } } catch {}
  };

  return (
    <div className="wrap santa">
      <Link className="btn btn-white btn-sm back-btn" href="/santa/">‹ Your games</Link>
      <SantaHead title={game.title} accent={isHost ? "(you host)" : ""} line={[game.budget && `Budget ${game.budget}`, game.theme && `Theme: ${game.theme}`].filter(Boolean).join(" · ") || "Secret Santa"} />

      {err && <p className="santa-err" role="alert">{err}</p>}
      <Countdown revealAt={revealAt} now={now} drawn={!!game.drawn_at} revealed={revealed} />

      {!game.drawn_at && (
        <section className="santa-card">
          <div className="santa-code"><span>Game code</span><b>{game.code}</b><button className="btn btn-white btn-sm" type="button" onClick={share}>Share invite</button></div>
          <h2>{d.players.length} {d.players.length === 1 ? "player" : "players"} joined</h2>
          <ul className="santa-players">
            {d.players.map((p) => (
              <li key={p.user_id}><span>{p.name}{p.user_id === game.host_id ? " · host" : ""}{p.user_id === meId ? " (you)" : ""}</span>
                {(isHost || p.user_id === meId) && <button type="button" className="santa-x" aria-label={`Remove ${p.name}`} onClick={async () => { const leaving = p.user_id === meId && !isHost; if (await run(() => rpc(sb, "santa_leave", { p_game: game.id, p_user: p.user_id }), leaving ? "You left the game" : `${p.name} removed`, !leaving) && leaving) router.push("/santa/"); }}>✕</button>}
              </li>
            ))}
          </ul>
          {isHost ? (
            <button className="btn btn-sun" type="button" disabled={d.players.length < 3} onClick={() => run(() => rpc(sb, "santa_draw", { p_game: game.id }), "Names drawn. Everyone can see their person now.")}>
              {d.players.length < 3 ? `Need ${3 - d.players.length} more to draw` : `Draw names for ${d.players.length}`}
            </button>
          ) : <p className="fine">The host draws names once everyone has joined.</p>}
        </section>
      )}

      {game.drawn_at && playing && myPair && <MyPerson name={nameOf(myPair.receiver_id)} santa={revealed && mySanta ? nameOf(mySanta.giver_id) : null} budget={game.budget} theme={game.theme} />}

      {game.drawn_at && (isHost || revealed) && (
        <section className="santa-card">
          <h2>{revealed ? "Who was whose Santa" : "All Santas (only you, the host, can see this)"}</h2>
          <AllPairs pairs={d.pairs} nameOf={nameOf} hidden={!revealed} />
        </section>
      )}

      {revealed && <GiftWall d={d} meId={meId} authId={authId} isHost={isHost} playing={playing} nameOf={nameOf} reload={load} />}

      {isHost && (
        <section className="santa-card santa-host">
          <h2>Host settings</h2>
          {!revealed && <RevealEditor current={game.reveal_at} onSave={(at) => run(() => rpc(sb, "santa_set_reveal", { p_game: game.id, p_reveal_at: at.toISOString() }), "Reveal time changed")} />}
          <DeleteGame onDelete={async () => { if (await run(() => deleteGame(sb, game.id, d.media), "Game deleted", false)) router.push("/santa/"); }} />
        </section>
      )}
    </div>
  );
}

function Countdown({ revealAt, now, drawn, revealed }: { revealAt: number; now: number; drawn: boolean; revealed: boolean }) {
  const ms = Math.max(0, revealAt - now);
  const when = new Date(revealAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  if (!ms && drawn && revealed) return <div className="santa-count done"><b>Santas revealed</b><span>{when}</span></div>;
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
  useEffect(() => { const off = () => setShow(false); addEventListener("pagehide", off); return () => removeEventListener("pagehide", off); }, []);
  return (
    <section className="santa-card santa-me">
      <span className="eyebrow">Only you can see this</span>
      {show ? (
        <><p>You are the Secret Santa for</p><h2 className="santa-name">{name}</h2>
          {(budget || theme) && <p className="fine">{[budget && `Budget ${budget}`, theme && `Theme: ${theme}`].filter(Boolean).join(" · ")}</p>}
          <button className="btn btn-white" type="button" onClick={() => setShow(false)}>Hide</button></>
      ) : <button className="btn btn-ink" type="button" onClick={() => setShow(true)}>Show who I gift</button>}
      <p className="santa-mysanta">{santa ? <>Your Santa was <b>{santa}</b></> : "Who your Santa is stays secret until the reveal."}</p>
    </section>
  );
}

function AllPairs({ pairs, nameOf, hidden }: { pairs: SantaPair[]; nameOf: (u: string) => string; hidden: boolean }) {
  const [show, setShow] = useState(!hidden);
  if (!show) return <button className="btn btn-white" type="button" onClick={() => setShow(true)}>Show all {pairs.length} pairs</button>;
  return (
    <>
      <ul className="santa-pairs">{pairs.map((p) => <li key={p.giver_id}><b>{nameOf(p.giver_id)}</b><span aria-hidden="true">→</span><span className="sr">gifts</span><b>{nameOf(p.receiver_id)}</b></li>)}</ul>
      {hidden && <button className="btn btn-white btn-sm" type="button" onClick={() => setShow(false)}>Hide</button>}
    </>
  );
}

function RevealEditor({ current, onSave }: { current: string; onSave: (d: Date) => void }) {
  const [v, setV] = useState(toLocalInput(new Date(current)));
  return (
    <form className="santa-inline" onSubmit={(e) => { e.preventDefault(); const at = new Date(v); if (!isNaN(at.getTime())) onSave(at); }}>
      <label className="santa-field"><span>Reveal Santas on</span><input type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} /></label>
      <button className="btn btn-white" type="submit">Save time</button>
    </form>
  );
}

function DeleteGame({ onDelete }: { onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <div className="santa-inline"><span>Delete the game, every pair, photo, video and vote? This cannot be undone.</span>
      <button className="btn btn-white" type="button" onClick={() => setSure(false)}>Keep it</button><button className="btn btn-pink" type="button" onClick={onDelete}>Delete for everyone</button></div>
  ) : <button className="santa-del" type="button" onClick={() => setSure(true)}>Delete this game</button>;
}

/* ---------------- after the reveal: gift opening posts, votes, leaderboard ---------------- */
function GiftWall({ d, meId, authId, isHost, playing, nameOf, reload }: { d: Data; meId: string; authId: string; isHost: boolean; playing: boolean; nameOf: (u: string) => string; reload: () => Promise<void> }) {
  const auth = useAuth(); const sb = auth.client!; const { toast } = useApp();
  const game = d.game!;
  const [caption, setCaption] = useState(""); const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const santaOf = (uid: string) => { const p = d.pairs.find((x) => x.receiver_id === uid); return p ? nameOf(p.giver_id) : null; };
  const myVote = (c: VoteCat) => d.votes.find((v) => v.voter_id === meId && v.category === c)?.media_id;
  const count = (c: VoteCat, m: number) => d.votes.filter((v) => v.category === c && v.media_id === m).length;

  const upload = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      if (file.type.startsWith("video/")) {
        if (file.size > VIDEO_MAX_MB * 1024 * 1024) throw new Error(`Videos can be up to ${VIDEO_MAX_MB} MB. Trim it and try again.`);
        if (!["video/mp4", "video/quicktime", "video/webm"].includes(file.type)) throw new Error("Use an MP4, MOV or WebM video.");
        await addPost(sb, game.id, authId, meId, file, file.type === "video/quicktime" ? "mov" : file.type === "video/webm" ? "webm" : "mp4", "video", caption);
      } else {
        const c = await compressImage(file, "gallery");
        await addPost(sb, game.id, authId, meId, c.blob, c.ext, "photo", caption);
      }
      setCaption(""); toast("Posted"); await reload();
    } catch (x) { toast(errText(x)); }
    setBusy(false); if (fileRef.current) fileRef.current.value = "";
  };
  const vote = async (c: VoteCat, m: number) => { try { await rpc(sb, "santa_vote", { p_game: game.id, p_category: c, p_media: m }); await reload(); } catch (x) { toast(errText(x)); } };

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
                        {CATS.map(([c, label]) => <button key={c} type="button" className={`pill ${myVote(c) === m.id ? "on" : ""}`} aria-pressed={myVote(c) === m.id} onClick={() => vote(c, m.id)}>{label} <small>{count(c, m.id) || ""}</small></button>)}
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
