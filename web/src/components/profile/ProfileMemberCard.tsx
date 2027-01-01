"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useRef, useState } from "react";
import { drawMemberCard, memberCardFont, type MemberCardDetails } from "./memberCardArt";
import styles from "./ProfileMemberCard.module.css";

const Lanyard = dynamic(() => import("./Lanyard"), { ssr: false });

export function ProfileMemberCard({ avatar, displayName, city, occupation, bio, words }: MemberCardDetails & { avatar: string | null }) {
  const stage = useRef<HTMLDivElement>(null);
  const title = useId();
  const [motion, setMotion] = useState(false);
  const [compact, setCompact] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [faces, setFaces] = useState<ReturnType<typeof drawMemberCard>>(null);
  const wordsText = words.join(" · ");

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotion(!preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const viewport = matchMedia("(max-width: 560px)");
    const update = () => {
      setCompact(viewport.matches);
      const hints = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
      setLowPower(viewport.matches && (!!hints.connection?.saveData || (hints.deviceMemory !== undefined && hints.deviceMemory <= 4)));
    };
    update();
    viewport.addEventListener("change", update);
    return () => viewport.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setInView(true);
      observer.disconnect();
    }, { rootMargin: "120px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!motion || lowPower || !inView || !avatar) return;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => setPhoto(image);
    image.src = avatar;
    return () => { image.onload = null; };
  }, [avatar, lowPower, inView, motion]);

  const animate = motion && !lowPower && inView && (!avatar || photo?.getAttribute("src") === avatar);

  useEffect(() => {
    if (!animate) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void memberCardFont().then(family => {
        if (!cancelled) setFaces(drawMemberCard({ displayName, city, occupation, bio, words: wordsText ? [wordsText] : [] }, avatar ? photo : null, family));
      });
    }, 100);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [animate, avatar, photo, displayName, city, occupation, bio, wordsText]);

  const showCanvas = animate && ready && !!faces;
  return (
    <section className={styles.section} aria-labelledby={title}>
      <div className={styles.info}>
        <h2 id={title}>Your Minglos ID</h2>
        <p>Your photo and profile details appear here as you add them.</p>
        <button type="button" className="btn btn-white" onClick={() => setFlipped(value => !value)}>
          {flipped ? "Show front" : "Show back"}
        </button>
        <p className={styles.hint} style={{ visibility: showCanvas ? "visible" : "hidden" }} aria-hidden={!showCanvas}>Drag the card to swing it. Tap to flip.</p>
      </div>
      <div ref={stage} className={styles.stage} data-motion-ready={showCanvas}>
        <div className={showCanvas ? styles.screenReaderCard : styles.fallback}>
          <div className={styles.card} data-back={flipped}>
            <div className={styles.wordmark}>minglos <small>Member card</small></div>
            {flipped ? <>
              <h3>About me</h3>
              <p className={styles.bio}>{bio || "Add a bio to make this card yours."}</p>
              {wordsText && <p className={styles.words}>{wordsText}</p>}
            </> : <>
              <div className={styles.portrait}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {avatar ? <img src={avatar} alt="Your profile photo" /> : <span aria-hidden="true">{Array.from(displayName)[0]?.toLocaleUpperCase() || "M"}</span>}
              </div>
              <h3>{displayName || "New member"}</h3>
              {city && <p>{city}</p>}
              {occupation && <p>{occupation}</p>}
            </>}
          </div>
        </div>
        {animate && faces && <div className={styles.canvas} aria-hidden="true">
          <Lanyard frontImage={faces.front} backImage={faces.back} cardColor="#ffffff" strapColor="#2d65ad"
            finish="matte" size={compact ? .73 : .64} strapLength={compact ? .15 : .26}
            damping={compact ? .78 : .65} breeze={compact ? .08 : .14} intro={!compact}
            flipped={flipped} onFlip={setFlipped} onReadyChange={setReady} />
        </div>}
      </div>
    </section>
  );
}
