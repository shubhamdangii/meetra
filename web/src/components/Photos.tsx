"use client";
import "./memories.css";
import Link from "next/link";
// Real meetup photos: polaroid strip + tap-to-open lightbox. Files come from public/images (see image-manifest).
import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";
import { lockScroll } from "@/lib/scrollLock";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Gallery } from "./fx";
import { responsiveImage } from "@/lib/responsive-images";

export type Photo = { src: string; caption?: string; memory?: boolean; albumRef?: string };
const ROT = [-3, 2, -1.5, 2.5, -2, 1.2];

export function PhotoStrip({ photos, label, auto = 0 }: { photos: Photo[]; label: string; auto?: number }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <Gallery label={label} auto={auto}>
        {photos.map((p, i) => (
          <motion.button key={p.src} type="button" className="polaroid" onClick={() => setOpen(i)} aria-label={`Open photo${p.caption ? `: ${p.caption}` : ""}`}
            initial={{ opacity: 0, y: 40, rotate: 0, scale: 0.9 }} whileInView={{ opacity: 1, y: 0, rotate: ROT[i % ROT.length], scale: 1 }}
            viewport={{ once: true, margin: "0px 0px -30px 0px" }} transition={{ type: "spring", stiffness: 160, damping: 18, delay: Math.min(i, 4) * 0.06 }}
            whileHover={{ rotate: 0, scale: 1.04, y: -6 }} whileTap={{ scale: 0.96 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} {...responsiveImage(p.src, "(max-width: 600px) 80vw, 440px")} alt={p.caption || "minglos meetup photo"} loading="lazy" decoding="async" draggable={false} />
            {p.caption && <span className="cap">{p.caption}</span>}
          </motion.button>
        ))}
      </Gallery>
      <Lightbox photos={photos} index={open} onIndex={setOpen} />
    </>
  );
}

/** Photos move sideways as the page scrolls down: the section stays pinned until the last photo is in view, then the page carries on.
 *  It's plain page scroll (no wheel/touch hijacking), so mouse, trackpad, touch, keyboard and scrolling back up all just work.
 *  Reduced motion: a normal swipe strip. */
const SPEED = 1.6;   // photos move 1.6 px sideways per px of page scroll
export function PinnedPhotoStrip({ photos, label, head }: { photos: Photo[]; label: string; head?: React.ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const outer = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);
  const [dist, setDist] = useState(0);
  const [still, setStill] = useState(false);
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  // the pinned range in page pixels: from "section reaches its sticky top" to "section bottom leaves", measured from the real layout
  const geo = useRef({ start: 0, len: 1 });
  useEffect(() => {
    const measure = () => {
      const t = track.current, v = view.current, o = outer.current; if (!t || !v || !o) return;
      // travel = track width minus the visible box (inside the padding), plus room for the last card's tilt; never past the screen edge
      const cs = getComputedStyle(v);
      const box = Math.min(v.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), window.innerWidth - 32);
      setDist(Math.max(0, t.scrollWidth - box + 14));
      const s = o.firstElementChild as HTMLElement;
      const stickyTop = parseFloat(getComputedStyle(s).top) || 0;
      geo.current = { start: o.getBoundingClientRect().top + window.scrollY - stickyTop, len: Math.max(1, o.offsetHeight - s.offsetHeight) };
    };
    measure();
    const ro = new ResizeObserver(measure); if (track.current) ro.observe(track.current); if (view.current) ro.observe(view.current); ro.observe(document.body);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, [photos.length, still, dist]);
  const { scrollY } = useScroll();
  // read the live position every frame (content above can change height), so the last photo lands exactly when the section un-pins
  const prog = useTransform(scrollY, () => {
    const o = outer.current; if (!o) return 0;
    const sEl = o.firstElementChild as HTMLElement;
    const top = parseFloat(getComputedStyle(sEl).top) || 0;
    const len = Math.max(1, o.offsetHeight - sEl.offsetHeight);
    return Math.min(1, Math.max(0, (top - o.getBoundingClientRect().top) / len));
  });
  const x = useTransform(prog, (p) => -dist * p);
  const pct = useTransform(prog, (p) => `${p * 100}%`);
  if (!photos.length) return null;
  if (still) return <>{head}<PhotoStrip photos={photos} label={label} /></>;
  // keyboard: tabbing to a photo scrolls the page to the point where that photo is on screen
  const focusPhoto = (el: HTMLElement) => {
    const v = view.current; if (!v || !dist) return;
    v.scrollLeft = 0;
    const want = Math.min(dist, Math.max(0, el.offsetLeft - 24)) / dist;
    window.scrollTo({ top: geo.current.start + want * geo.current.len, behavior: "smooth" });
  };
  return (
    <>
      <div ref={outer} className="pin" style={{ height: `calc(var(--pin-h) + ${Math.round(dist / SPEED)}px)` }}>
        <div className="pin-sticky">
          {head}
          <div ref={view} className="pin-view" role="region" aria-label={label}>
            <motion.div ref={track} className="pin-track" style={{ x }}>
              {photos.map((p, i) => (
                <motion.button key={p.src} type="button" className="polaroid" onClick={() => setOpen(i)} onFocus={(e) => focusPhoto(e.currentTarget)}
                  aria-label={`Open photo ${i + 1} of ${photos.length}${p.caption ? `: ${p.caption}` : ""}`} style={{ rotate: ROT[i % ROT.length] }}
                  whileHover={{ rotate: 0, scale: 1.04, y: -6 }} whileTap={{ scale: 0.96 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.src} {...responsiveImage(p.src, "(max-width: 600px) 80vw, 440px")} alt={p.caption || "minglos meetup photo"} loading="lazy" decoding="async" draggable={false} />
                  {p.caption && <span className="cap">{p.caption}</span>}
                </motion.button>
              ))}
            </motion.div>
          </div>
          <div className="pin-bar" aria-hidden="true"><motion.i style={{ width: pct }} /></div>
        </div>
      </div>
      <Lightbox photos={photos} index={open} onIndex={setOpen} />
    </>
  );
}

export function Lightbox({ photos, index, onIndex }: { photos: Photo[]; index: number | null; onIndex: (i: number | null) => void }) {
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState("");
  const backdropTap = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const isOpen = index !== null && photos.length > 0;
  useEffect(() => { if (!isOpen) return; const previous = document.activeElement; const timer = setTimeout(() => dialog.current?.querySelector<HTMLButtonElement>(".lb-close")?.focus({ preventScroll: true }), 0); return () => { clearTimeout(timer); if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); }; }, [isOpen]);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (index === null) return;
    if (!photos.length || index < 0 || index >= photos.length) { onIndex(null); return; }
    const k = (e: KeyboardEvent) => {
      if (e.key === "Tab") { const nodes = dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled]),a[href]"); if (nodes?.length) { const first=nodes[0], last=nodes[nodes.length-1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } }
      if (e.key === "Escape") onIndex(null);
      if (e.key === "ArrowRight") onIndex((index + 1) % photos.length);
      if (e.key === "ArrowLeft") onIndex((index - 1 + photos.length) % photos.length);
    };

    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); };
  }, [index, photos.length, onIndex]);
  useEffect(() => { if (isOpen) return lockScroll(); }, [isOpen]);
  if (!mounted) return null;
  const p = index === null ? null : photos[index];
  return createPortal(
    <AnimatePresence>
      {p && index !== null && (
        <motion.div className={p.memory ? "lightbox mg-memory-view" : "lightbox"} ref={dialog} role="dialog" aria-modal="true" aria-label="Photo viewer"
          onPointerDownCapture={e => { backdropTap.current = e.target === e.currentTarget; }}
          onPointerCancel={() => { backdropTap.current = false; }}
          onClick={e => { if (backdropTap.current && e.target === e.currentTarget) onIndex(null); }}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.figure key={p.src} onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.85, rotate: -3, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            drag={photos.length > 1 ? "x" : false} dragSnapToOrigin dragElastic={0.5}
            onDragEnd={(_, info) => {
              const { x, y } = info.offset;
              if (Math.abs(x) < 1.3 * Math.abs(y)) return;
              const flick = Math.abs(x) >= 28 && Math.sign(x) * info.velocity.x > 500;
              if (Math.abs(x) >= 60 || flick) onIndex((index - Math.sign(x) + photos.length) % photos.length);
            }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {failed === p.src ? <div role="status"><p>Photo unavailable. Try another photo or retry.</p><button type="button" className="btn btn-white" onClick={() => setFailed("")}>Retry photo</button></div> : <img src={p.src} onError={() => setFailed(p.src)} alt={p.caption || "minglos meetup photo"} draggable={false} />}
            <figcaption>{p.caption || " "}{!p.memory && <span>{index + 1} / {photos.length}</span>}</figcaption>
          </motion.figure>
          {p.memory && <div className="mg-memory-tools" onClick={event=>event.stopPropagation()}>
            <span role="status" aria-atomic="true">{index+1} / {photos.length}</span>
            {p.albumRef && <Link href={"/past/?diary="+encodeURIComponent(p.albumRef)} onClick={()=>onIndex(null)}>View album ↗</Link>}
          </div>}
          <button type="button" className="lb-close" aria-label="Close" onClick={() => onIndex(null)}>✕</button>
          {photos.length > 1 && <>
            <button type="button" className="lb-nav prev" aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); onIndex((index - 1 + photos.length) % photos.length); }}>‹</button>
            <button type="button" className="lb-nav next" aria-label="Next photo" onClick={(e) => { e.stopPropagation(); onIndex((index + 1) % photos.length); }}>›</button>
          </>}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
