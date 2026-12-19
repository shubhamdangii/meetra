"use client";

import { responsiveImage } from "@/lib/responsive-images";
import Link from "next/link";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { lockScroll } from "@/lib/scrollLock";
import styles from "./GiftSurprise.module.css";

const originalGift = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/green-surprise-gift.webp";
// The shimmer mask and both clipped layers use one identical, small asset.
const giftArt = responsiveImage(originalGift).srcSet?.split(", ").find(item => item.endsWith(" 192w"))?.split(" ")[0] ?? originalGift;

const roasts = [
  { title: "I’m empty too. Just like your life.", detail: "You thought there was a coupon in here? Fair. How about chai, good company, and a reason to get off the couch?" },
  { title: "Your social battery is at 1%.", detail: "Bold of it to be dying when you haven’t left the house. Try one meetup. You can recharge after." },
  { title: "Your group chat has a world tour planned.", detail: "And somehow nobody can make it to chai on Saturday. Pick a plan you can actually show up to." },
  { title: "You call it a quiet weekend.", detail: "Your couch calls it a hostage situation. Take a chai break somewhere else for once." },
  { title: "You clicked a gift before replying to ‘any plans?’", detail: "Excellent reflexes. Now put them to work and find somewhere to go." },
];

export default function GiftSurprise() {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const releaseScroll = useRef<(() => void) | null>(null);
  const paper = useRef<HTMLSpanElement>(null);
  const revealTimer = useRef<number | null>(null);
  const [unwrapping, setUnwrapping] = useState(false);
  const previousRoast = useRef(-1);
  const [roastIndex, setRoastIndex] = useState(0);
  const roast = roasts[roastIndex];
  const id = useId();

  useEffect(() => () => {
    if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
    releaseScroll.current?.();
  }, []);

  function reveal() {
    if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
    revealTimer.current = null;
    const node = dialog.current;
    if (!node || node.open) return;
    const visiblePaper = paper.current?.getBoundingClientRect();
    node.showModal();

    if (visiblePaper && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      node.style.setProperty("--lift-x", `${visiblePaper.x + visiblePaper.width / 2 - window.innerWidth / 2}px`);
      node.style.setProperty("--lift-y", `${visiblePaper.y + visiblePaper.height / 2 - window.innerHeight / 2}px`);
      node.style.setProperty("--lift-scale", String(Math.min(visiblePaper.width / width, visiblePaper.height / height)));
    }
    title.current?.focus({ preventScroll: true });
  }

  function open() {
    if (!dialog.current || dialog.current.open || revealTimer.current !== null) return;
    const previous = previousRoast.current;
    const option = previous < 0 ? 0 : Math.floor(Math.random() * (roasts.length - 1));
    const next = previous >= 0 && option >= previous ? option + 1 : option;
    previousRoast.current = next;
    setRoastIndex(next);
    releaseScroll.current = lockScroll();
    setUnwrapping(true);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reveal();
      return;
    }
    revealTimer.current = window.setTimeout(reveal, 950);
  }

  function restore() {
    releaseScroll.current?.();
    releaseScroll.current = null;
    setUnwrapping(false);
    button.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button ref={button} type="button" className={styles.button} aria-label="Unwrap the surprise gift" aria-haspopup="dialog" data-unwrapping={unwrapping} onClick={open}>
        <span className={styles.trigger} aria-hidden="true">
          <span className={styles.parcel}>
            <span className={styles.flash} />
            <span className={styles.inside} />
            <span ref={paper} className={styles.paper} onAnimationEnd={event => {
              if (event.target === event.currentTarget && revealTimer.current !== null) reveal();
            }} />
            <img className={styles.base} src={giftArt} width={256} height={256} loading="lazy" decoding="async" alt="" />
            <img className={styles.lid} src={giftArt} width={256} height={256} loading="lazy" decoding="async" alt="" />
            <span className={styles.shimmer} style={{ "--gift-mask": `url("${giftArt}")` } as CSSProperties} />
          </span>
        </span>
      </button>

      <dialog ref={dialog} className={styles.dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-detail`}
        onClose={restore} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className={styles.note}>
          <button type="button" className={styles.close} aria-label="Close surprise" onClick={() => dialog.current?.close()}>×</button>
          <span className={styles.ribbon}>Surprise!</span>
          <h2 ref={title} id={`${id}-title`} tabIndex={-1}>{roast.title}</h2>
          <p id={`${id}-detail`}>{roast.detail}</p>
          <Link className={styles.cta} href="/events/?booking=open" onClick={() => dialog.current?.close()}>Find a plan →</Link>
        </div>
      </dialog>
    </>
  );
}
