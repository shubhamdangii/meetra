"use client";
import { useEffect, useRef, useState } from "react";
import { useRpc, useCall, fmtDT } from "./shared";
import { automaticTrendingGame, DEFAULT_TRENDING_GAME, TRENDING_GAMES, trendingCover, trendingGame, type TrendingMode, type TrendingSettings } from "@/lib/trending-games";
import "./trending-games.css";

export function AdminTrendingGames() {
  const query = useRpc<TrendingSettings>("admin_homepage_trending");
  const call = useCall();
  const [mode, setMode] = useState<TrendingMode>("manual");
  const [gameId, setGameId] = useState(DEFAULT_TRENDING_GAME);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  // Rankings can be refreshed without discarding unsaved edits.
  const saved = query.data;
  useEffect(() => {
    if (saved && trendingGame(saved.manual_game)) { setMode(saved.mode); setGameId(saved.manual_game); }
  }, [saved?.revision, saved?.manual_game, saved?.mode]);
  const ranks = saved?.rankings ?? [];
  const automaticId = automaticTrendingGame(ranks);
  const preview = trendingGame(mode === "manual" ? gameId : automaticId)!;
  const current = trendingGame(saved?.effective_game);
  const dirty = !!saved && (mode !== saved.mode || gameId !== saved.manual_game);
  async function save() {
    if (!saved || !dirty || lock.current || query.loading) return;
    lock.current = true; setBusy(true);
    try {
      const result = await call<TrendingSettings>("admin_set_homepage_trending", { p_mode: mode, p_game: gameId, p_revision: saved.revision }, "Trending settings saved");
      if (result) await query.reload();
    } finally { lock.current = false; setBusy(false); }
  }
  if (query.error) return <section className="adm-section"><h2>Homepage trending games</h2><p role="alert">Couldn’t load trending settings. <button className="btn btn-white btn-sm" onClick={query.reload}>Retry</button></p></section>;
  if (!saved || !current) return <section className="adm-section"><p role="status">{query.loading ? "Loading trending settings…" : "Trending settings unavailable. Check the database setup."}</p><button className="btn btn-white btn-sm" disabled={query.loading} onClick={query.reload}>Retry</button></section>;
  const enabled = !busy && !query.loading;
  return <section className="adm-section adm-trending">
    <div className="adm-trending-head"><div><h2>Homepage trending games</h2><p className="muted">Choose which game appears in the existing Trending now banner.</p></div><span className="adm-trending-live">Live: {current.name}</span></div>
    <div className="adm-trending-grid">
      <div className="adm-trending-panel">
        <fieldset disabled={!enabled}><legend>Selection mode</legend>
          <div className="adm-trending-modes">
            {(["manual", "automatic"] as const).map(m => <label key={m} className={mode === m ? "selected" : ""}><input type="radio" name="trending-mode" checked={mode === m} onChange={() => setMode(m)} />{m === "manual" ? "Manual" : "Automatic"}</label>)}
          </div>
        </fieldset>
        {mode === "manual" ? <label className="adm-trending-select">Featured game<select className="select" value={gameId} disabled={!enabled} onChange={e => setGameId(e.target.value)}>{TRENDING_GAMES.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select><small>Stays featured until an admin changes it.</small></label>
          : <div className="adm-trending-rule"><b>Most played · last 7 days</b><p>Counts actual recorded game starts, including online rooms. If no games have been played, Secret Santa stays featured.</p></div>}
        <div className="adm-trending-actions"><button type="button" className="btn btn-sun" disabled={!enabled || !dirty} onClick={save}>{busy ? "Saving…" : "Save settings"}</button>
          <button type="button" className="btn btn-white btn-sm" disabled={!enabled || !dirty} onClick={() => {setMode(saved.mode);setGameId(saved.manual_game);}}>Discard changes</button></div>
        <p className="fine">{dirty ? "Unsaved changes · preview only" : `Saved · ${fmtDT(saved.updated_at)}`}</p>
      </div>
      <div className="adm-trending-panel">
        <h3>Homepage preview</h3><article className="adm-trending-preview" aria-label="Featured game preview">
          <img src={trendingCover(preview.id)} alt={preview.name + " cover"} />
          <div><small>Trending now</small><h3>{preview.name}</h3><p>{preview.description}</p><span className="adm-trending-preview-cta">Play Now →</span></div>
        </article><p className="fine">Preview uses the game's dedicated artwork. Homepage keeps its current banner layout.</p>
      </div>
    </div>
    <div className="adm-trending-panel">
      <div className="adm-trending-head"><div><h3>Most played</h3><p className="muted">Rolling 7 days · recorded starts, not page views or unique people.</p></div><button type="button" className="btn btn-white btn-sm" disabled={!enabled} onClick={query.reload}>Refresh</button></div>
      {!ranks.length ? <p>No recorded starts in the last 7 days.</p> : <ol className="adm-trending-ranking">{ranks.slice(0, 5).map((r, i) => {
        const g = trendingGame(r.game_id); if (!g) return null;
        return <li key={r.game_id}><span>{i+1}</span><img src={trendingCover(g.id)} alt="" /><b>{g.name}</b><strong>{Number(r.play_count).toLocaleString("en-IN")} <small>starts</small></strong></li>;
      })}</ol>}
    </div>
  </section>;
}
