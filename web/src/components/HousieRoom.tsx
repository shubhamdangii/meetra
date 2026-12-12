"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";

const patterns = ["Early Five", "Top Line", "Middle Line", "Bottom Line", "Full House"];
type Claim = { player: string; name: string; pattern: string; status: "pending" | "verified" | "declined"; paper: boolean };
type State = { called: number[]; ticket: (number | null)[][]; claims: Claim[] };

export function HousieRoom({ sb, code, revision, host }: {
  sb: SupabaseClient; code: string; revision: number; host: boolean;
}) {
  const [state, setState] = useState<State>();
  const [paper, setPaper] = useState(false);
  const [pattern, setPattern] = useState(patterns[0]);
  const [marks, setMarks] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const lock = useRef(false);
  const load = useCallback(async (action = "view", args: Record<string, string | boolean | number> = {}) => {
    const seq = ++sequence.current;
    const result = await sb.rpc("housie_room", { p_code: code, p_action: action, ...args });
    if (seq !== sequence.current) return;
    if (result.error) setError(result.error.message);
    else { setState(result.data as State); setError(""); }
  }, [sb, code]);
  useEffect(() => { if (!lock.current) void load(); }, [load, revision]);
  async function act(action: string, args: Record<string, string | boolean | number> = {}) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await load(action, args); }
    catch { setError("Connection interrupted. Retry when you’re back online."); }
    finally { lock.current = false; setBusy(false); }
  }

  if (!state) return <p role={error ? "alert" : "status"}>{error || "Getting the Housie board…"} {error && <button className="pill" onClick={() => void act("view")}>Retry</button>}</p>;

  const number = state.called.at(-1);
  return <div className="mg-housie">
    <div className="mg-housie-top">
      <div><span className="eyebrow">Current number</span><strong aria-live="polite">{number ?? "—"}</strong></div>
      <div><b>{state.called.length} of 90 called</b><p>{number ? "Recent · " + state.called.slice(-5).reverse().join(" · ") : "Waiting for the first call."}</p>
        {host && <button className="btn btn-sun" disabled={busy || state.called.length >= 90} onClick={() => void act("call", { p_next: state.called.length })}>Call next number</button>}
      </div>
    </div>
    <div className="mg-number-grid" aria-label="Called numbers">
      {Array.from({length:90}, (_,i) => <span className={state.called.includes(i+1) ? "called" : ""} key={i} aria-label={state.called.includes(i+1)?`${i+1} called`:undefined}>{i+1}</span>)}
    </div>
    <div className="og-row" aria-label="Ticket type">
      <button className="pill" aria-pressed={!paper} onClick={() => setPaper(false)}>Phone ticket</button>
      <button className="pill" aria-pressed={paper} onClick={() => setPaper(true)}>Paper ticket</button>
    </div>
    {paper ? <p>Mark each called number on your paper ticket. Show the host your ticket when you claim.</p> :
      <div className="mg-ticket" aria-label="Your private Housie ticket">{state.ticket.flat().map((n,i) => n === null
        ? <span key={i} aria-hidden="true" />
        : <button key={i} type="button" disabled={!state.called.includes(n)} aria-pressed={marks.includes(n)}
            onClick={() => setMarks(prev => prev.includes(n) ? prev.filter(m => m !== n) : [...prev,n])}>{n}</button>)}</div>}
    <form onSubmit={e => { e.preventDefault(); void act("claim",{ p_pattern: pattern,p_paper: paper }); }}>
      <label>Claim pattern<select value={pattern} onChange={e => setPattern(e.target.value)}>{patterns.map(p=><option key={p}>{p}</option>)}</select></label>
      <button className="btn btn-ink" disabled={busy || !state.called.length}>{paper ? "Send claim to host" : "Check my claim"}</button>
    </form>
    {!!state.claims.length && <div><h3>Claims</h3><ul className="og-roster">{state.claims.map(claim => <li key={claim.player+claim.pattern}>
      <span>{claim.name} · {claim.pattern} · {claim.status}</span>
      {host && claim.paper && claim.status==="pending" && <div className="og-row">
        <button className="pill" disabled={busy} onClick={()=>void act("accept",{p_player:claim.player,p_pattern:claim.pattern})}>Verify</button>
        <button className="pill" disabled={busy} onClick={()=>void act("decline",{p_player:claim.player,p_pattern:claim.pattern})}>Decline</button>
      </div>}
    </li>)}</ul></div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
