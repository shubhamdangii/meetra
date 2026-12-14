"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";

type Status = { available: boolean; connected: boolean; pending: boolean; last4: string | null };
type Challenge = { sender: string; code: string; expires_at: string };

export function BookingWhatsAppSettings() {
  const { client, session } = useAuth();
  const [status, setStatus] = useState<Status | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [hostPreference, setHostPreference] = useState<boolean | null>(null);
  const [hostBusy, setHostBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    if (!client || !session) return;
    try {
      const result = await client.rpc("my_booking_whatsapp");
      if (!result.error && result.data) {
        const current = result.data as Status;
        setStatus(current);
        if (current.connected) {
          const preference = await client.rpc("my_host_whatsapp_preference");
          setHostPreference(!preference.error && typeof preference.data === "boolean" ? preference.data : null);
        } else setHostPreference(null);
      }
    } catch { /* Missing migration or offline; do not affect profile settings. */ }
  }, [client, session]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!status?.pending && !challenge) return;
    const poll = window.setInterval(() => { void refresh(); }, 4000);
    const focus = () => { void refresh(); };
    window.addEventListener("focus", focus);
    return () => { window.clearInterval(poll); window.removeEventListener("focus", focus); };
  }, [status?.pending, challenge, refresh]);
  useEffect(() => {
    if (status && !status.pending) setChallenge(null);
  }, [status?.connected, status?.pending]);

  async function start() {
    if (!client || busy) return;
    setBusy(true); setError("");
    try {
      const response = await client.rpc("start_booking_whatsapp");
      if (response.error || !response.data) throw new Error("Could not connect.");
      setChallenge(response.data as Challenge);
      await refresh();
    } catch { setError("Couldn't start the connection. Please try again."); }
    finally { setBusy(false); }
  }
  async function stop() {
    if (!client || busy) return;
    setBusy(true); setError("");
    try {
      const response = await client.rpc("stop_booking_whatsapp");
      if (response.error) throw response.error;
      setChallenge(null);
      await refresh();
    } catch { setError("Couldn't disable updates. Please try again."); }
    finally { setBusy(false); }
  }
  async function setHostUpdates(enabled: boolean) {
    if (!client || hostBusy || !status?.connected) return;
    setHostBusy(true); setError("");
    try {
      const result = await client.rpc("set_host_whatsapp_preference", { p_enabled: enabled });
      if (result.error || result.data !== enabled) throw new Error("Preference not confirmed");
      setHostPreference(enabled);
    } catch { setError("Couldn’t update host notifications. Please try again."); }
    finally { setHostBusy(false); }
  }
  if (!status || (!status.available && !status.connected)) return null;
  const expired = challenge && Date.parse(challenge.expires_at) <= Date.now();
  const link = challenge && !expired && /^[1-9][0-9]{7,14}$/.test(challenge.sender)
    ? "https://wa.me/" + challenge.sender + "?text=" + encodeURIComponent("MINGLOS UPDATES " + challenge.code) : null;

  return <section id="whatsapp-updates" className="pf-extra notify-settings" aria-labelledby="booking-wa-title">
    <div>
      <span className="eyebrow">Booking updates</span>
      <h2 id="booking-wa-title">WhatsApp notifications</h2>
      <p className="muted">Get booking, payment and refund updates on your WhatsApp. Optional — no promotional messages. Your number stays private.</p>
      {status.connected && <small className="notify-state on" role="status">Connected · ending in {status.last4}</small>}
      {status.connected && hostPreference !== null && <label style={{display:"flex",alignItems:"flex-start",gap:8,marginTop:10,fontSize:13}}>
        <input type="checkbox" checked={hostPreference} disabled={hostBusy || busy} onChange={e=>void setHostUpdates(e.target.checked)} />
        <span>Also send me host-account updates on WhatsApp, including if the Minglos team makes me a host.</span>
      </label>}
      {!status.available && <small className="notify-state">Temporarily paused. You can still disconnect.</small>}
      {status.available && !status.connected && !status.pending && <small className="notify-state">Not connected</small>}
      {status.pending && <p className="notify-feedback" role="status">Waiting for your WhatsApp message. Send the prefilled message yourself to verify and opt in. The link expires in 15 minutes.</p>}
      {expired && <p className="notify-feedback">Link expired. Get a new link below.</p>}
      {error && <p className="notify-feedback" role="alert">{error}</p>}
      <p className="muted"><small>Turn this off anytime here or send STOP to our WhatsApp number.</small></p>
    </div>
    <div style={{display:"flex", flexDirection:"column", gap:8, alignItems:"flex-end"}}>
      {status.available && link && <a className="btn btn-ink btn-sm" href={link} target="_blank" rel="noopener noreferrer">Open WhatsApp ↗</a>}
      {status.available && !status.connected && !link && <button className="btn btn-ink btn-sm" type="button" disabled={busy} onClick={() => void start()}>{busy ? "Connecting…" : status.pending || expired ? "Get verification link" : "Connect WhatsApp"}</button>}
      {status.connected || status.pending || challenge ? <button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={() => void stop()}>{status.connected ? "Disconnect" : "Cancel connection"}</button> : null}
      {status.pending && <button className="linkish" type="button" onClick={() => void refresh()}>Check connection</button>}
    </div>
  </section>;
}
