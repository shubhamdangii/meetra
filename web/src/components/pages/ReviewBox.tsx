"use client";
import "../memories.css";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { burstFrom, buzz } from "../fx";
import { hasDoorPass, type MyRequest } from "../plans";
import { buildEvents, endsAt, type CustomPlan, type MeetEvent } from "@/lib/events";
import { reviewWindow } from "@/lib/review-window";

export const REVIEW_TAGS: [string, string][] = [["welcome", "made me feel welcome"], ["flowing", "kept it flowing"], ["safe", "felt safe"], ["fun", "so much fun"], ["organised", "well organised"]];

/** Private booking views may retain finished events omitted from the discovery catalog.
 * Only query refs from this member's confirmed bookings; do not revive upcoming/inactive events in Explore.
 */
export function usePastBookedEvents(rows: MyRequest[] | null | undefined, byId: (id: string) => MeetEvent | undefined, catalogLoaded: boolean) {
  const { client, me } = useAuth();
  const uid = me?.id;
  const refs = JSON.stringify([...new Set((rows ?? []).filter(r => ["approved", "attended"].includes(r.status) && !byId(r.plan_ref)).map(r => r.plan_ref))].sort());
  const [result, setResult] = useState<{ uid: string; refs: string; events: Map<string, MeetEvent> } | null>(null);
  useEffect(() => {
    const missing: string[] = JSON.parse(refs);
    if (!client || !uid || !catalogLoaded || !missing.length) return;
    let active = true;
    void (async () => {
      try {
        const all: CustomPlan[] = [];
        for (let i = 0; i < missing.length; i += 50) {
          const { data, error } = await client.from("custom_plans").select("*").in("plan_ref", missing.slice(i, i + 50)).eq("status", "approved").is("deleted_at", null).lte("ends_at", new Date().toISOString());
          if (error) throw error;
          all.push(...((data ?? []) as CustomPlan[]).filter(c => c.status === "approved" && !c.deleted_at && Date.parse(c.ends_at) <= Date.now()));
        }
        if (!active) return;
        const allowed = new Set(missing);
        const events = buildEvents(new Date(), all.map(c => ({ ...c, is_active: true })), new Set(), [...new Set(all.map(c => c.city_slug))]).all
          .filter(e => allowed.has(e.id) && endsAt(e).getTime() <= Date.now());
        setResult({ uid, refs, events: new Map(events.map(e => [e.id, e])) });
      } catch { if (active) setResult({ uid, refs, events: new Map() }); }
    })();
    return () => { active = false; };
  }, [client, uid, refs, catalogLoaded]);
  return result?.uid === uid && result?.refs === refs ? result.events : undefined;
}

export function ReviewBox({ event, booking, now = Date.now() }: { event: MeetEvent; booking: MyRequest | null | undefined; now?: number }) {
  const { session } = useAuth();
  if (!session || !booking || booking.refund_status || !hasDoorPass(event, booking)) return null;
  const window = reviewWindow(event, now);
  if (window === "soon") return null;
  if (window === "closed") return <p className="plan-note">Review period closed.</p>;
  return <RateBox key={session.user.id + ":" + event.id} planRef={event.id} hostAssigned={!!event.hostId} />;
}

/* One shared review editor for past bookings and passes. */
function RateBox({ planRef, hostAssigned }: { planRef: string; hostAssigned: boolean }) {
  const auth = useAuth(); const { toast } = useApp();
  const [stars, setStars] = useState(0); const [hover, setHover] = useState(0); const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [done, setDone] = useState<number | null>(null); const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loaded, setLoaded] = useState(false), [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const sending = useRef(false), alive = useRef(true);
  const savedReview = useRef({ stars: 0, text: "", tags: [] as string[] });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!auth.client || !auth.me) return;
    let active = true; setLoaded(false); setError("");
    void Promise.resolve(auth.client.from("host_reviews").select("rating,comment,tags").eq("plan_ref", planRef).eq("user_id", auth.me.id).maybeSingle())
      .then(({ data, error }) => {
        if (!active) return; if (error) throw error;
        if (data) { const rating = Number(data.rating); const comment = data.comment ?? "", tags = Array.isArray(data.tags) ? data.tags : [];
          if (Number.isInteger(rating) && rating >= 1 && rating <= 5) { setDone(rating); setStars(rating); setText(comment); setTags(tags); savedReview.current = { stars: rating, text: comment, tags }; }
        }
        setLoaded(true);
      }).catch(() => { if (active) setError("Couldn’t load your review. Please retry."); });
    return () => { active = false; };
  }, [auth.client, auth.me?.id, planRef, revision]);
  async function send(ev: React.MouseEvent<HTMLButtonElement>) {
    if (!stars || !auth.client || !loaded || sending.current) return;
    const btn = ev.currentTarget, submitted = { stars, text: text.trim(), tags: [...tags] };
    sending.current = true; setBusy(true); setError("");
    try {
      const { error } = await auth.client.rpc("submit_review", { p_plan_ref: planRef, p_rating: submitted.stars, p_comment: submitted.text, p_tags: submitted.tags });
      if (error) throw error;
      if (!alive.current) return;
      savedReview.current = submitted; setDone(submitted.stars); setStars(submitted.stars); setText(submitted.text); setTags(submitted.tags); setEditing(false);
      burstFrom(btn, ["⭐", "💜", "✨"], 14); buzz(); toast(done ? "Rating updated ✓" : "Thanks for the review ✓");
    } catch (e) { if (alive.current) setError((e as { message?: string }).message || "Couldn’t save your review. Check your connection and retry."); }
    finally { sending.current = false; if (alive.current) setBusy(false); }
  }
  if (!loaded) return <div className="rate-box">{error ? <p role="alert">{error} <button type="button" className="linkish" onClick={() => setRevision(v => v+1)}>Retry</button></p> : <p role="status">Loading your review…</p>}</div>;
  // already rated: show it right here; tap a star (or Edit) to change it, no need to open the plan page
  if (done && !editing) return (
    <div className="rate-done">
      <span>Your rating</span>
      <div className="rate-stars sm" role="radiogroup" aria-label={`Your rating: ${done} of 5. Tap to change`}>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={done === n} aria-label={`Change to ${n} star${n > 1 ? "s" : ""}`} className={done >= n ? "on" : ""} onClick={() => { setStars(n); setEditing(true); }}>★</button>)}
      </div>
      {text.trim() && <p className="rate-review-quote">“{text.trim()}”</p>}
      <button type="button" className="linkish" onClick={() => { setStars(done); setEditing(true); }}>Edit</button>
    </div>
  );
  return (
    <div className="rate-box">
      <b>{done ? "Update your rating" : hostAssigned ? "How was your host?" : "How was this meetup?"}</b>
      <div className="rate-stars" role="radiogroup" aria-label="Rating out of 5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <motion.button key={n} type="button" role="radio" disabled={busy} aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
            className={(hover || stars) >= n ? "on" : ""} whileTap={{ scale: 1.4, rotate: 15 }} onMouseEnter={() => setHover(n)} onClick={() => { setStars(n); buzz(8); }}>★</motion.button>
        ))}
      </div>
      {stars > 0 && <div className="rv-tags" role="group" aria-label={hostAssigned ? "What did your host do well?" : "What went well?"}>{REVIEW_TAGS.map(([k, l]) => (
        <button key={k} type="button" disabled={busy} aria-pressed={tags.includes(k)} className={tags.includes(k) ? "on" : ""} onClick={() => setTags((t) => t.includes(k) ? t.filter((x) => x !== k) : [...t, k])}>{l}</button>
      ))}</div>}
      {stars > 0 && <textarea rows={2} maxLength={600} disabled={busy} aria-label="Your review" placeholder="What would you tell someone coming solo for the first time?" value={text} onChange={(e) => setText(e.target.value)} />}
      {error && <p className="form-msg err" role="alert">{error}</p>}
      {stars > 0 && <div className="rate-foot">
        {done && <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => { setStars(savedReview.current.stars); setText(savedReview.current.text); setTags(savedReview.current.tags); setError(""); setEditing(false); }}>Cancel</button>}
        <button type="button" className="btn btn-ink btn-sm" disabled={busy} onClick={send}>{busy ? "Saving…" : done ? "Save rating" : "Send review"}</button>
      </div>}
    </div>
  );
}

