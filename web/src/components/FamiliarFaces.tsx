"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cityName, eventUrl } from "@/lib/events";
import { useAuth } from "./AuthProvider";
import "./familiar-faces.css";
import { SettingsInfo } from "./SettingsInfo";

type Face = { first_name: string; avatar_url: string | null };
type MatchedEvent = { plan_ref: string; title: string; city_slug: string; starts_at: string; count: number; faces: Face[] };
type Result = { enabled: boolean; has_attended: boolean; events: MatchedEvent[] };
const dateLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function FaceAvatar({ face }: { face: Face }) {
  const [failed, setFailed] = useState(false);
  return <span className="ff-avatar" aria-hidden="true">
    {face.avatar_url && !failed && /^https:\/\//.test(face.avatar_url) ? <img src={face.avatar_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : (face.first_name.trim()[0] || "?").toUpperCase()}
  </span>;
}

export function FamiliarFaces() {
  const { session, me, client } = useAuth();
  if (!session || !me || !client) return null;
  return <FamiliarFacesSession key={session.user.id + ":" + me.id} />;
}

function FamiliarFacesSession() {
  const { client } = useAuth();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    if (!client) return;
    const n = ++version.current;
    try {
      const { data, error } = await client.rpc("my_familiar_faces");
      if (n !== version.current) return;
      if (error || !data || typeof data.enabled !== "boolean" || !Array.isArray(data.events)) throw new Error("Unavailable");
      setResult(data as Result);
      setError(false);
    } catch {
      if (n !== version.current) return;
      setResult(null);
      setError(true);
    }
  }, [client]);
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden) void load(); };
    const onVisible = () => { if (document.hidden) { ++version.current; setResult(null); } else void load(); };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => { ++version.current; window.clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);
  // No cached or public relationship data; signed-out or first-time guests see no section.
  if (!result?.has_attended && !error) return null;
  return <section className="wrap sec familiar-faces" aria-labelledby="familiar-faces-title">
    <div className="sec-head ff-head">
      <div><h2 className="h2" id="familiar-faces-title">Familiar <span className="serif">faces.</span></h2>
        <p>Good company, round two. Find people you’ve met at Minglos who are coming to another meetup.</p></div>
      <Link className="btn btn-white btn-sm" href="/profile/#familiar-faces-settings">Privacy settings</Link>
    </div>
    {error ? <p role="status" className="ff-note">Familiar Faces couldn’t load. <button type="button" className="linkish" onClick={() => void load()}>Retry</button></p>
      : !result?.enabled ? <div className="ff-note">Only members who opt in can see and be seen. <Link className="btn btn-sun btn-sm" href="/profile/#familiar-faces-settings">Turn on Familiar Faces</Link></div>
      : result.events.length === 0 ? <p className="ff-note">No familiar faces on upcoming plans yet. Keep making memories!</p>
      : <div className="ff-grid">{result.events.map(event => <article key={event.plan_ref} className="ff-card">
        <time dateTime={event.starts_at}>{dateLabel.format(new Date(event.starts_at))} · {cityName(event.city_slug)}</time>
        <h3>{event.title}</h3>
        <ul aria-label="Familiar faces" className="ff-people">{event.faces.map((face, index) => <li key={index + ":" + face.first_name + ":" + (face.avatar_url ?? "")}><FaceAvatar face={face}/><span>{face.first_name || "Member"}</span></li>)}</ul>
        <p>{event.count} familiar {event.count === 1 ? "face is" : "faces are"} going.</p>
        <Link className="btn btn-ink btn-sm" href={eventUrl(event.plan_ref)}>View meetup →</Link>
      </article>)}</div>}
  </section>;
}

export function FamiliarFacesSettings() {
  const { session, me, client } = useAuth();
  if (!session || !me || !client) return null;
  return <FamiliarFacesPreference key={session.user.id + ":" + me.id} />;
}

function FamiliarFacesPreference() {
  const { client } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    if (!client) return;
    const n = ++version.current;
    setError(false); setMessage("");
    try {
      const { data, error } = await client.rpc("my_familiar_faces_enabled");
      if (n !== version.current) return;
      if (error || typeof data !== "boolean") throw new Error("Unavailable");
      setEnabled(data);
    } catch { if (n === version.current) { setEnabled(null); setError(true); setMessage("Couldn’t load your preference."); } }
  }, [client]);
  useEffect(() => { void load(); return () => { ++version.current; }; }, [load]);
  async function toggle() {
    if (!client || enabled === null || busy) return;
    const n = ++version.current, next = !enabled;
    setBusy(true); setMessage(""); setError(false);
    try {
      const { data, error } = await client.rpc("set_my_familiar_faces", { p_enabled: next });
      if (n !== version.current) return;
      if (error || data !== next) throw new Error("Unavailable");
      setEnabled(next); setMessage(next ? "Familiar Faces is on." : "Familiar Faces is off.");
    } catch { if (n === version.current) { setError(true); setMessage("Couldn’t save your preference. Check your connection and retry."); } }
    finally { if (n === version.current) setBusy(false); }
  }
  return <section className="pf-extra ff-settings" id="familiar-faces-settings" aria-labelledby="ff-settings-title">
    <SettingsInfo title="Familiar Faces" heading="h2" headingId="ff-settings-title">
      <p>Opt in to see first names and profile photos of members you’ve actually attended a past meetup with, when they have a confirmed upcoming booking. Those same opted-in members can see yours. No contact details or past meetup history are shared. Blocked members are excluded both ways.</p>
    </SettingsInfo>
    <div className="ff-setting-row"><strong>{enabled === null ? (error ? "Unavailable" : "Checking…") : enabled ? "On" : "Off"}</strong>
      {enabled === null && error ? <button type="button" className="btn btn-white btn-sm" onClick={() => void load()}>Retry</button> : <button type="button" className="btn btn-white btn-sm" role="switch" aria-label="Familiar Faces" aria-checked={enabled === true} disabled={enabled === null || busy} onClick={() => void toggle()}>{busy ? "Saving…" : enabled ? "Turn off" : "Turn on"}</button>}
    </div>
    {message && <p role={error ? "alert" : "status"}>{message}</p>}
  </section>;
}
