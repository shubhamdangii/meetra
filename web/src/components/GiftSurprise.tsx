"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { lockScroll } from "@/lib/scrollLock";
import styles from "./GiftSurprise.module.css";

const giftArt = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/green-surprise-gift.webp";

export default function GiftSurprise() {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const releaseScroll = useRef<(() => void) | null>(null);
  const paper = useRef<HTMLSpanElement>(null);
  const revealTimer = useRef<number | null>(null);
  const [unwrapping, setUnwrapping] = useState(false);
  const id = useId();
  const filterId = `${id}-current`;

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
    <div className={`wrap ${styles.section}`}>
      <button ref={button} type="button" className={styles.button} aria-haspopup="dialog" data-unwrapping={unwrapping} onClick={open}>
        <span className={styles.trigger} aria-hidden="true">
          <svg viewBox="0 0 120 120" className={styles.edge} fill="none">
            <defs>
              <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
                <feTurbulence type="turbulence" baseFrequency=".13" numOctaves="2" seed="8" result="noise" />
                <feDisplacementMap in="SourceGraphic" in2="noise" scale="5.8" xChannelSelector="R" yChannelSelector="G" />
              </filter>
            </defs>
            <rect x="6" y="6" width="108" height="108" rx="15" stroke="#95f887" strokeWidth="3.6" opacity=".28" filter={`url(#${filterId})`} />
            <rect className={styles.current} x="6" y="6" width="108" height="108" rx="15" pathLength="100" stroke="#b8ff8a" strokeWidth="1.9" filter={`url(#${filterId})`} />
            <rect className={styles.spark} x="7" y="7" width="106" height="106" rx="14" pathLength="100" stroke="#e9ffb5" strokeWidth="1.1" filter={`url(#${filterId})`} />
          </svg>
          <span className={styles.parcel}>
            <span className={styles.inside} />
            <span ref={paper} className={styles.paper} onAnimationEnd={event => {
              if (event.target === event.currentTarget && revealTimer.current !== null) reveal();
            }} />
            <Image className={styles.base} src={giftArt} width={256} height={256} loading="lazy" unoptimized alt="" />
            <Image className={styles.lid} src={giftArt} width={256} height={256} loading="lazy" unoptimized alt="" />
          </span>
        </span>
        <span className={styles.message}>
          <strong className={styles.headline}>A little something for you.</strong>
          <span className={styles.unwrap}>Tap to unwrap</span>
        </span>
      </button>

      <dialog ref={dialog} className={styles.dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-detail`}
        onClose={restore} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className={styles.note}>
          <button type="button" className={styles.close} aria-label="Close surprise" onClick={() => dialog.current?.close()}>×</button>
          <span className={styles.ribbon}>Surprise!</span>
          <h2 ref={title} id={`${id}-title`} tabIndex={-1}>I’m empty too. Just like your life.</h2>
          <p id={`${id}-detail`}>You thought there was a coupon in here? Fair. How about chai, good company, and a reason to get off the couch?</p>
          <Link className={styles.cta} href="/events/?booking=open" onClick={() => dialog.current?.close()}>Find a plan →</Link>
        </div>
      </dialog>
    </div>
  );
}
