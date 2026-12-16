"use client";
// /merch/: minglos merch, Drop 01. Pick a piece, colour and size, and join the drop (interest only, nothing to pay today).
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { burstFrom } from "../fx";
import { Modal } from "../admin/shared";
import { CONFIG } from "@/lib/config";
import { shareEventText } from "@/lib/event-sharing";
import { merchPath } from "@/lib/public-pages";
import { DROP_FAQ, MERCH, MERCH_CATS, type MerchItem, merchById } from "@/lib/merch";

type Mine = { item: string; colour: string; size: string; contact_ok: boolean; fulfilment_status: string };
const GENDERS = [["women", "Women"], ["men", "Men"], ["all", "All"]] as const;

const merchandiseAsset = (file: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/merch/${file}`;

function MerchRender({ m, side, colour, alt }: { m: MerchItem; side: "cover" | "back"; colour?: string; alt: string }) {
  const src = merchandiseAsset(`${m.id}-${side === "back" ? "back" : "cover"}.webp`);
  const mask = merchandiseAsset(`${m.id}-${side === "back" ? "back" : "cover"}-fabric-mask.webp`);
  const detailMask = merchandiseAsset(`${m.id}-${side === "back" ? "back" : "cover"}-detail-mask.webp`);
  const tinted = colour && colour.toLowerCase() !== m.colours[0].hex.toLowerCase();
  return (
    <span className={`mx-product-render${tinted ? " tinted" : ""}`}>
      {tinted && <>
        <span className="mx-product-tint" aria-hidden="true" style={{ backgroundColor: colour, maskImage: `url("${mask}")`, WebkitMaskImage: `url("${mask}")` }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="mx-product-shading" src={src} alt="" aria-hidden="true" style={{ maskImage: `url("${mask}")`, WebkitMaskImage: `url("${mask}")` }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="mx-product-print" src={src} alt="" aria-hidden="true" style={{ maskImage: `url("${detailMask}")`, WebkitMaskImage: `url("${detailMask}")` }} />
      </>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!tinted && <img className="mx-product-cover" src={src} alt={alt} decoding="async" width={480} height={600} />}
    </span>
  );
}

export default function MerchPage({ itemId }: { itemId?: string }) {
  const item = itemId ? merchById(itemId) : undefined;
  const auth = useAuth(); const { toast, confirm } = useApp();
  const [gender, setGender] = useState<(typeof GENDERS)[number][0]>("all");
  const [cat, setCat] = useState<string>("all");
  const [onlyMine, setOnlyMine] = useState(false);
  const [back, setBack] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<MerchItem | null>(null);
  const owner = auth.me?.id;
  const [result, setResult] = useState<{ owner: string; rows: Mine[]; error: boolean } | null>(null);
  const mine = result && result.owner === owner ? result.rows : [];
  const failed = !!result && result.owner === owner && result.error;
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const sequence = useRef(0);
  const loadMine = useCallback(async () => {
    const seq = ++sequence.current;
    if (!auth.client || !owner) { setResult(null); return; }
    try {
      const { data, error } = await auth.client.from("merch_interest").select("item,colour,size,contact_ok,fulfilment_status").eq("user_id", owner);
      if (seq !== sequence.current) return;
      setResult(prev => ({owner, rows: error ? prev?.owner === owner ? prev.rows : [] : (data as Mine[]) ?? [], error: !!error}));
    } catch { if (seq === sequence.current) setResult(prev => ({owner, rows: prev?.owner === owner ? prev.rows : [], error:true})); }
  }, [auth.client, owner]);
  useEffect(() => { loadMine(); return () => { ++sequence.current; }; }, [loadMine]);
  useEffect(() => { setOpen(null); }, [owner]);
  async function changeDrop(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await action(); } catch { toast("Couldn’t confirm the change. Refresh and retry."); }
    finally { lock.current = false; setBusy(false); }
  }

  const list = useMemo(() => item ? [item] : MERCH.filter((m) =>
    (gender === "all" || m.gender === gender || m.gender === "unisex") && (cat === "all" || m.cat === cat) && (!onlyMine || mine.some((x) => x.item === m.id))), [item, gender, cat, onlyMine, mine]);

  return (
    <div className="wrap mx">
      <section className="page-hero mx-hero">
        <span className="eyebrow">minglos merch · Drop 01</span>
        {item ? <><h1>{item.name}</h1><p>{item.blurb} {item.fit} {item.fabric}</p><Link href="/merch/">See all Drop 01 pieces</Link></> : <>
        <h1>Wear the <span className="serif">plan.</span></h1>
        <p>The chai glass from dinner, the run-club cap, the board-games tote. Pick a piece and join the drop. It&apos;s free to join.</p></>}
      </section>

      {!item && <div className="mx-bar">
        <div className="mx-seg" role="radiogroup" aria-label="Who it's for">
          {GENDERS.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={gender === k} className={gender === k ? "on" : ""} onClick={() => setGender(k)}>
              {gender === k && <motion.span layoutId="mx-g" className="bg" transition={{ type: "spring", stiffness: 480, damping: 36 }} />}<span className="tx">{l}</span>
            </button>
          ))}
        </div>
        <select className="select mx-cat" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>{MERCH_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" className={`mx-mine ${onlyMine ? "on" : ""}`} onClick={() => setOnlyMine((x) => !x)} aria-pressed={onlyMine}>My drops <b>{mine.length}</b></button>
      </div>}

      {failed && <p role="alert">Couldn’t load your drops. <button className="linkish" onClick={loadMine}>Retry</button></p>}
      {onlyMine && owner && !result && <p role="status">Loading your drops…</p>}
      {onlyMine && (failed || (owner && !result)) ? null : !list.length ? <div className="mx-empty"><span aria-hidden="true">🧺</span><b>{onlyMine ? "You haven't joined a drop yet." : "Nothing here yet."}</b>{onlyMine && <button className="linkish" onClick={() => setOnlyMine(false)}>See all pieces</button>}</div> : (
        <motion.div className="mx-grid" layout>
          <AnimatePresence mode="popLayout">
            {list.map((m, i) => {
              const b = !!back[m.id]; const joined = mine.find((x) => x.item === m.id);
              return (
                <motion.article layout key={m.id} className="mx-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ type: "spring", stiffness: 300, damping: 28, delay: Math.min(i, 8) * 0.03 }}>
                  <button type="button" className="mx-img" onClick={() => setOpen(m)} aria-label={`Open ${m.name}`}>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span key={b ? "back" : "front"} className="mx-face" initial={{ rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} exit={{ rotateY: -90, opacity: 0 }} transition={{ duration: 0.22 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img className="mx-product-cover" src={merchandiseAsset(`${m.id}-${b ? "back" : "cover"}.webp`)} alt={`3D ${b ? "back" : "front"} view of ${m.name}`} loading={i < 4 ? "eager" : "lazy"} decoding="async" width={480} height={600} />
                      </motion.span>
                    </AnimatePresence>
                    {joined && <span className="mx-joined">✓ Joined</span>}
                  </button>
                  <button type="button" className="mx-flip" onClick={() => setBack((x) => ({ ...x, [m.id]: !b }))} aria-pressed={b}>{b ? "Front" : "Back"}</button>
                  <Link href={merchPath(m.id)} prefetch={false} className="mx-meta" onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                    event.preventDefault();
                    setOpen(m);
                  }}>
                    <small>{m.gender === "unisex" ? "Unisex" : m.gender === "women" ? "Women" : "Men"} · {m.cat}</small>
                    <b>{m.name}</b>
                    <span className="mx-dots" aria-label={`${m.colours.length} colours`}>{m.colours.map((c) => <i key={c.name} style={{ background: c.hex }} title={c.name} />)}</span>
                  </Link>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}

      <section className="mx-before">
        <span className="eyebrow">Drop 01 · limited first run</span>
        <h2>Before you join</h2>
        <p className="muted">Founding member price, shown when it&apos;s your turn. Nothing to pay today.</p>
        <div>{DROP_FAQ.map(([q, a], i) => <details key={q} className="acc" open={i === 0}><summary>{q}</summary><div className="acc-body">{a}</div></details>)}</div>
      </section>

      <Modal open={!!open} onClose={() => setOpen(null)} wide title={open ? open.name : ""}>
        {open && <><div className="acts">
          <button type="button" className="btn btn-white btn-sm" onClick={async () => {
            const outcome = await shareEventText(`${open.name} · Minglos Drop 01
${CONFIG.siteUrl}${merchPath(open.id)}`);
            if (outcome === "copied") toast("Piece details copied");
            if (outcome === "manual") toast("Couldn’t share. Open the piece link to copy it.");
          }}>Share piece ↗</button>
          {item?.id !== open.id && <Link href={merchPath(open.id)} className="btn btn-white btn-sm">Open piece page</Link>}
        </div><Piece key={open.id} m={open} busy={busy || !!failed} mine={mine.find((x) => x.item === open.id)} onOpen={(id) => setOpen(merchById(id) ?? null)}
          onJoin={(colour, size, contact, btn) => changeDrop(async () => {
            if (!auth.requireLogin(item ? merchPath(item.id) : "/merch/")) return;
            const { error } = await auth.client!.rpc("join_merch_drop", { p_item: open.id, p_colour: colour, p_size: size, p_contact_ok: contact });
            if (error) return toast("⚠️ " + error.message);
            burstFrom(btn, ["🧺", "✨", "💜"], 12); toast("You’re in the drop ✓"); await loadMine();
          })}
          onLeave={() => changeDrop(async () => {
            if (!(await confirm({ title: `Leave the drop for ${open.name}?`, body: "You can join again any time while the drop is open.", ok: "Leave" }))) return;
            const { error } = await auth.client!.rpc("leave_merch_drop", { p_item: open.id });
            if (error) return toast("⚠️ " + error.message);
            toast("Removed from your drops"); await loadMine();
          })} /></>}
      </Modal>
    </div>
  );
}

function Piece({ m, mine, busy, onJoin, onLeave, onOpen }: { m: MerchItem; mine?: Mine; busy: boolean; onJoin: (colour: string, size: string, contact: boolean, btn: HTMLElement) => void; onLeave: () => void; onOpen: (id: string) => void }) {
  const [contact, setContact] = useState(!!mine?.contact_ok);
  const locked = !!mine && !["interested","contacted"].includes(mine.fulfilment_status);
  const [colour, setColour] = useState(mine?.colour ?? m.colours[0].name);
  const [size, setSize] = useState(mine?.size ?? (m.sizes.length === 1 ? m.sizes[0] : ""));
  useEffect(() => { setColour(mine?.colour ?? m.colours[0].name); setSize(mine?.size ?? (m.sizes.length === 1 ? m.sizes[0] : "")); }, [m.id, mine]);
  const baseColour = m.colours[0].hex;
  const selectedHex = m.colours.find((c) => c.name === colour)?.hex ?? baseColour;
  const pairs = m.pairs.map(merchById).filter(Boolean) as MerchItem[];
  return (
    <div className="mx-piece">
      <div className="mx-views">
        <motion.figure initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <MerchRender m={m} side="cover" colour={selectedHex} alt={`3D front view of ${m.name}`} />
          <figcaption>3D front</figcaption>
        </motion.figure>
        <motion.figure initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <MerchRender m={m} side="back" colour={selectedHex} alt={`3D back view of ${m.name}`} />
          <figcaption>3D back</figcaption>
        </motion.figure>
        <motion.figure initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mx-product-detail" src={merchandiseAsset(`${m.id}-detail.webp`)} alt={`${m.name} styled on a model`} decoding="async" width={640} height={800} />
          <figcaption>Fit reference</figcaption>
        </motion.figure>
      </div>
      <span className="mx-code">{m.gender === "unisex" ? "Unisex" : m.gender === "women" ? "Women" : "Men"} · {m.cat} · {m.code}</span>
      <h2 className="mx-name">{m.name}</h2>
      <p className="mx-price serif">Founding member price</p>
      <p className="mx-note"><b>Drop 01 · limited first run</b> Revealed when it&apos;s your turn. Nothing to pay today.</p>
      <p className="mx-blurb">{m.blurb}</p>
      <dl className="mx-spec"><div><dt>Fit</dt><dd>{m.fit}</dd></div><div><dt>Fabric</dt><dd>{m.fabric}</dd></div><div><dt>Colours</dt><dd>{m.colours.map((c) => c.name).join(" / ")}</dd></div></dl>
      <div className="mx-pick">
        <span className="mx-lbl">Colour <b>{colour}</b></span>
        <div className="mx-swatches" role="radiogroup" aria-label="Colour">{m.colours.map((c) => (
          <button key={c.name} type="button" role="radio" aria-checked={colour === c.name} aria-label={c.name} className={colour === c.name ? "on" : ""} style={{ background: c.hex }} onClick={() => setColour(c.name)} />
        ))}</div>
      </div>
      <div className="mx-pick">
        <span className="mx-lbl">Size {size && <b>{size}</b>}</span>
        <div className="mx-sizes" role="radiogroup" aria-label="Size">{m.sizes.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={size === s} className={size === s ? "on" : ""} onClick={() => setSize(s)}>{s}</button>
        ))}</div>
      </div>
      {mine && <p className="fine">Status: {mine.fulfilment_status.replaceAll("_", " ")}</p>}
      <label className="check"><input type="checkbox" checked={contact} disabled={locked || busy} onChange={e => setContact(e.target.checked)} /> Allow the team to contact me on WhatsApp about this drop.</label>
      {locked && <p className="fine">This drop is being fulfilled. Contact support for changes.</p>}
      <div className="mx-cta">
        <motion.button whileTap={{ scale: 0.96 }} className="btn btn-sun btn-block" disabled={!size || busy || locked} onClick={(e) => onJoin(colour, size, contact, e.currentTarget)}>
          {!size ? "Pick a size" : mine ? (mine.colour === colour && mine.size === size && mine.contact_ok === contact ? "✓ You're in the drop" : "Update my drop") : "Join the drop"}
        </motion.button>
        {mine && <button type="button" className="linkish" disabled={busy || locked} onClick={onLeave}>Leave this drop</button>}
      </div>
      {DROP_FAQ.slice(0, 1).concat(DROP_FAQ.slice(2)).map(([q, a]) => <details key={q} className="acc"><summary>{q}</summary><div className="acc-body">{a}</div></details>)}
      {pairs.length > 0 && <div className="mx-pairs"><span className="mx-lbl">Wear it with</span>
        <div>{pairs.map((p) => <button key={p.id} type="button" onClick={() => onOpen(p.id)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mx-pair-img" src={merchandiseAsset(`${p.id}-cover.webp`)} alt={`3D product render of ${p.name}`} loading="lazy" decoding="async" width={480} height={600} />
          <span>{p.name}</span>
        </button>)}</div></div>}
      <p className="muted" style={{ fontSize: 12.5, marginTop: 14 }}>Questions? <Link href="/safety/#contact" style={{ textDecoration: "underline" }}>Contact us</Link></p>
    </div>
  );
}
