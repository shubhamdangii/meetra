"use client";
import { AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { deviceId, useAuth } from "../AuthProvider";
import { Poster } from "../ui";
import { burst, buzz } from "../fx";
import { type MeetEvent, EVENT_TYPES, eventUrl, hostLine, hostNames, ideaRef, priceLabel, priceShort, relDay, bookingState, typeImages } from "@/lib/events";
import { store } from "@/lib/store";
import { refreshPlanCount, usePlanCount } from "@/lib/eventMedia";
import { getSupabase } from "@/lib/supabase";

type Reaction = "interested" | "skip";
/** A deck card: a real dated plan, or an event type with no date yet (an "idea"). */
type Item = { id: string; e?: MeetEvent; idea?: { type: string; img: string | null } };
const KEY = "mt-swipes";

function useRankedCounts(refs: string[]) {
  const [rows, setRows] = useState<{ ref: string; likes: number }[]>([]);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const client = getSupabase();
      if (!client || document.visibilityState !== "visible") return;
      const result: { plan_ref: string; interested: number }[] = [];
      for (let i = 0; i < refs.length; i += 300) {
        const { data, error } = await client.rpc("plan_counts", { p_refs: refs.slice(i, i + 300) });
        if (error) return;
        result.push(...(data ?? []));
      }
      if (active) setRows(result.map(row => ({ ref: row.plan_ref, likes: row.interested })));
    };
    void load();
    const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [refs]);
  return rows;
}

function SwipeCard({ e, idea, planRef, top, depth, onDecide, onOpen, today }: {
  e?: MeetEvent; idea?: Item["idea"]; planRef: string; top: boolean; depth: number; onDecide: (r: Reaction) => void; onOpen: () => void; today: Date;
}) {
  const counts = usePlanCount(planRef, true, top ? 3000 : 0);
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 220], [-14, 14]);
  const yes = useTransform(x, [20, 110], [0, 1]);
  const no = useTransform(x, [-110, -20], [1, 0]);
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > 110 || info.velocity.x > 600) onDecide("interested");
    else if (info.offset.x < -110 || info.velocity.x < -600) onDecide("skip");
    else if (info.offset.y < -130) onOpen();
  };
  return (
    <motion.article className="scard" style={{ x, rotate, zIndex: 10 - depth, cursor: top ? "grab" : "default" }}
      drag={top ? true : false} dragSnapToOrigin dragElastic={0.6} onDragEnd={onDragEnd} whileDrag={{ cursor: "grabbing", scale: 1.02 }}
      onTap={() => top && Math.abs(x.get()) < 4 && onOpen()}
      initial={{ scale: 0.9, y: 30, opacity: 0 }}
      animate={{ scale: 1 - depth * 0.05, y: depth * 14, opacity: depth > 2 ? 0 : 1 - depth * 0.15 }}
      variants={{ gone: (custom: Reaction) => ({ x: custom === "interested" ? 600 : -600, rotate: custom === "interested" ? 28 : -28, opacity: 0, transition: { duration: 0.35 } }) }}
      exit="gone"
      transition={{ type: "spring", stiffness: 260, damping: 24 }}>
      <motion.span className="stamp-lbl yes" style={{ opacity: yes }}>INTERESTED</motion.span>
      <motion.span className="stamp-lbl no" style={{ opacity: no }}>SKIP</motion.span>
      {e ? <>
        <Poster e={e} title />
        <div className="sbody">
          <span className="when">{relDay(e.date, today)} · {e.time} · {e.area}</span>
          <h2>{e.title}</h2>
          <p>{e.blurb}</p>
          <div className="row"><span><b>{priceShort(e)}</b> {priceLabel(e)}</span><span className="muted">{hostLine(e)}</span></div>
          {counts && counts.skipped !== null && <div className="s-counts" aria-label={`${counts.interested} likes, ${counts.skipped} dislikes`}><span>♥ {counts.interested} likes</span><span>× {counts.skipped} dislikes</span></div>}
        </div>
      </> : idea && <>
        <div className="poster idea" style={{ ["--bg" as string]: "#FFE7A8" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {idea.img ? <img className="photo" src={idea.img} alt="" loading="lazy" /> : <><div className="blob" /><span className="em" aria-hidden="true">✨</span></>}
          <span className="idea-tag">No date yet</span>
        </div>
        <div className="sbody">
          <span className="when">Event idea · would you join?</span>
          <h2>{idea.type}</h2>
          <p>Tap ♥ if you would come. When enough people want it, we plan a date and you see it here first.</p>
          {counts && counts.skipped !== null && <div className="s-counts" aria-label={`${counts.interested} likes, ${counts.skipped} dislikes`}><span>♥ {counts.interested} likes</span><span>× {counts.skipped} dislikes</span></div>}
        </div>
      </>}
    </motion.article>
  );
}

export default function SwipePage() {
  const { ready, upcoming, inCity, today, isSaved, toggleSave, city, toast } = useApp();
  const auth = useAuth();
  const router = useRouter();
  const [swipes, setSwipes] = useState<Record<string, Reaction>>({});
  const [undo, setUndo] = useState<string[]>([]);
  const [lastDir, setLastDir] = useState<Reaction>("skip");
  useEffect(() => { setSwipes(store.get(KEY, {})); }, []);
  // logged in: your own swipes come from your account, so phone and laptop show the same deck
  const touched = useRef(new Set<string>());   // swiped or undone on this page: never overwritten by the server answer
  useEffect(() => {
    if (!auth.client || !auth.session) return;
    auth.client.rpc("my_interests").then(({ data }) => {
      if (!data?.length) return;
      setSwipes((s) => {
        const n = { ...s }; const seen = new Set<string>();
        for (const r of data as { plan_ref: string; reaction: Reaction }[]) {   // newest first: the first one per plan wins
          if (seen.has(r.plan_ref) || touched.current.has(r.plan_ref)) continue;
          seen.add(r.plan_ref); n[r.plan_ref] = r.reaction;
        }
        store.set(KEY, n); return n;
      });
    }, () => {});
  }, [auth.client, auth.session]);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Item | null>(null);
  const totals = usePlanCount(receipt?.id ?? "", !!receipt, 3000);
  const [showAllRanks, setShowAllRanks] = useState(false);
  useEffect(() => { setUndo([]); setReceipt(null); }, [city]);

  // Every date of every plan still taking requests in the chosen city (same list as Explore minus closed ones), soonest first.
  // Then every event type that has no open date yet, A-Z: the same list on every device.
  const deck = useMemo((): Item[] => {
    const evs = upcoming.filter(inCity).filter((e) => bookingState(e) === "open");
    const dated = new Set(evs.flatMap((e) => [e.eventType ?? "", e.title]));
    const ideas = EVENT_TYPES.filter((t) => !dated.has(t)).sort((a, b) => a.localeCompare(b))
      .map((t): Item => ({ id: ideaRef(t, city), idea: { type: t, img: typeImages(t)[0] ?? null } }));
    return [...evs.map((e): Item => ({ id: e.id, e })), ...ideas];
  }, [upcoming, inCity, city]);
  const rankRefs = useMemo(() => deck.map(item => item.id), [deck]);
  const ranked = useRankedCounts(rankRefs);
  const left = deck.filter((x) => !swipes[x.id]);
  const top = left[0];

  const current = useRef(top?.id);
  current.current = top?.id;
  async function commit(items: Item[], reaction?: Reaction) {
    if (lock.current || !items.length) return;
    const client = auth.client;
    if (!client) { toast("Couldn’t connect. Please try again."); return; }
    lock.current = true;
    setBusy(true);
    try {
      const device = deviceId();
      for (let i = 0; i < items.length; i += 400) {
        const ids = items.slice(i, i + 400).map(item => item.id);
        const { error } = reaction
          ? await client.rpc("record_interest", { p_device: device, p_plan_ref: ids[0], p_reaction: reaction })
          : await client.rpc("clear_interest", { p_device: device, p_refs: ids });
        if (error) throw error;
        ids.forEach(id => { touched.current.add(id); refreshPlanCount(id); });
        setSwipes(previous => {
          const next = { ...previous };
          for (const id of ids) {
            if (reaction) next[id] = reaction;
            else delete next[id];
          }
          store.set(KEY, next);
          return next;
        });
        setUndo(u => reaction ? [...u, ids[0]] : u.filter(id => !ids.includes(id)));
      }
      const item = items[0];
      setReceipt(items.length === 1 ? item : null);
      if (reaction) {
        setLastDir(reaction);
        buzz(reaction === "interested" ? 18 : 8);
        if (reaction === "interested") {
          if (item.e && !isSaved(item.id)) toggleSave(item.id);
          burst(window.innerWidth / 2, window.innerHeight * 0.45, ["💖", "🔥", "✨", "😍"], 14);
        }
      }
    } catch {
      toast("Couldn’t save your change. Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const decide = (r: Reaction) => {
    if (top && current.current === top.id) void commit([top], r);
  };
  const open = useCallback(() => { if (!lock.current && top?.e) router.push(eventUrl(top.e)); }, [top, router]);
  const back = () => {
    const item = deck.find(x => x.id === undo[undo.length - 1]);
    if (item) void commit([item]);
  };

  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).closest("input,textarea,select")) return;
      if (ev.key === "ArrowRight") decide("interested");
      else if (ev.key === "ArrowLeft") decide("skip");
      else if (ev.key === "ArrowUp") open();
      else if (ev.key === "Backspace") { ev.preventDefault(); back(); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  const liked = deck.filter((x) => x.e && swipes[x.id] === "interested").map((x) => x.e!);
  const likedIdeas = deck.filter((x) => x.idea && swipes[x.id] === "interested").length;
  return (
    <div className="wrap">
      <div className="swipe-wrap">
        <div className="swipe-top">
          <div><span className="eyebrow">Discover</span><h1>Swipe your <span className="serif">week.</span></h1></div>
          <span className="muted" style={{ fontWeight: 700, fontSize: 14 }}>{ready && deck.length ? `${Math.min(deck.length - left.length + 1, deck.length)} of ${deck.length}` : ""}</span>
        </div>

        <div role="status" style={{ display: "flex", gap: 8, minHeight: 20, margin: "-6px 0 8px", fontSize: 13, alignItems: "center" }}>
          {busy ? "Saving…" : receipt && <>
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{receipt.e?.title ?? receipt.idea?.type}</span>
            <span style={{ flexShrink: 0 }}>{totals && totals.skipped !== null ? `♥ ${totals.interested} likes · × ${totals.skipped} dislikes` : "Updating totals…"}</span>
          </>}
        </div>
        <div className="deck" onDragStartCapture={event => event.preventDefault()} style={!left.length && ready ? { height: "auto" } : undefined} aria-live="polite">
          {!ready && <div className="skeleton" style={{ position: "absolute", inset: 0 }} />}
          <AnimatePresence custom={lastDir}>
            {left.slice(0, 3).map((x, i) => (
              <SwipeCard key={x.id} e={x.e} idea={x.idea} planRef={x.id} top={i === 0} depth={i} onDecide={decide} onOpen={open} today={today} />
            )).reverse()}
          </AnimatePresence>
          {ready && !left.length && (
            <motion.div className="done-card" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}>
              <div style={{ fontSize: 44 }}>🎉</div><h2>You&apos;ve seen everything for now</h2>
              <p className="muted">{liked.length ? `You're interested in ${liked.length} plan${liked.length > 1 ? "s" : ""}. Request a seat before they fill up.` : likedIdeas ? "" : "Nothing caught your eye? New plans are added every week."}{likedIdeas ? `${liked.length ? " " : ""}You want ${likedIdeas} event idea${likedIdeas > 1 ? "s" : ""}. We plan the most wanted ones first.` : ""}</p>
              {liked.length > 0 && <ul className="liked-list">{liked.map((e) => <li key={e.id}><Link href={eventUrl(e)}><span>{e.emoji} {e.title}</span><span className="muted">{relDay(e.date, today)} →</span></Link></li>)}</ul>}
              <button className="btn btn-white btn-sm" disabled={busy} onClick={() => void commit(deck)}>Start over</button>
            </motion.div>
          )}
        </div>

        {ranked.length > 0 && <section className="most-wanted" aria-label="Most wanted plans">
          <button className="mw-heading" aria-expanded={showAllRanks} onClick={() => setShowAllRanks(v => !v)}>
            <span><small>THE CROWD PICK</small><b>🔥 Most wanted this week</b></span>
            <span>{showAllRanks ? "Show less ↑" : "Top picks ↓"}</span>
          </button>
          <div className="mw-list">{[...ranked].sort((a,b) => b.likes-a.likes || a.ref.localeCompare(b.ref)).slice(0,showAllRanks?8:3).map((row,index) => {
            const item=deck.find(entry=>entry.id===row.ref); if(!item) return null;
            const max=Math.max(1,...ranked.map(x=>x.likes));
            return <div className="mw-row" key={row.ref}><span className="mw-rank">{String(index+1).padStart(2,"0")}</span><span className="mw-name">{item.e?.title??item.idea?.type}</span><span className="mw-votes">♥ {row.likes}</span><span className="mw-track"><i style={{width:`${row.likes?Math.max(8,row.likes/max*100):0}%`}}/></span></div>;
          })}</div>
        </section>}

        <div className="swipe-btns">
          <motion.button whileTap={{ scale: 0.85 }} whileHover={{ y: -3 }} className="sbtn small" disabled={busy || !undo.length} onClick={back} title="Undo (Backspace)" aria-label="Undo last swipe">↩</motion.button>
          <motion.button whileTap={{ scale: 0.85 }} whileHover={{ y: -3 }} className="sbtn no" disabled={busy || !top} onClick={() => decide("skip")} title="Skip (←)" aria-label="Skip this plan">✕</motion.button>
          <motion.button whileTap={{ scale: 0.85 }} whileHover={{ y: -3, scale: 1.05 }} className="sbtn yes" disabled={busy || !top} onClick={() => decide("interested")} title="Interested (→)" aria-label="I'm interested">♥</motion.button>
          <motion.button whileTap={{ scale: 0.85 }} whileHover={{ y: -3 }} className="sbtn small" disabled={busy || !top?.e} onClick={open} title="Details (↑)" aria-label="Open plan details">ⓘ</motion.button>
        </div>
        <p className="swipe-hint">Swipe right if you&apos;re interested, left to skip. Your ♥ plans are saved to <Link href="/saved/" style={{ textDecoration: "underline" }}>Your plans</Link>.</p>
      </div>
    </div>
  );
}
