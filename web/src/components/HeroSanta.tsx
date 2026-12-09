"use client";

import Image from "next/image";
import { type MouseEvent, useRef } from "react";
import { useApp } from "./AppProvider";
import styles from "./HeroSanta.module.css";

const ornamentSrc = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/landing-santa.webp";

const surprises = [
  { title: "Kya pata, iss Christmas tumhara person mil jaaye. 👀", detail: "Santa ka hint: pehle ek meetup pe toh jao." },
  { title: "Iss Christmas, teri wali thrill mil sakti hai. 🎄", detail: "Santa se gift maanga tha. Usne weekend ka plan bhej diya." },
  { title: "Please don’t touch me. 🎅", detail: "Ek hi coat hai bhai, dry clean pe dena padega." },
  { title: "Santa bola, ek baar solo aa ke toh dekh. ✨", detail: "Bagal wali seat pe kaun baithega? Woh surprise hai." },
  { title: "Iss Christmas kuch toh pak raha hai. ☕", detail: "Chai bhi ho sakti hai, chemistry bhi." },
];

export function HeroSanta() {
  const { showPlanReaction } = useApp();
  const previousIndex = useRef<number | null>(null);

  function revealCard(event: MouseEvent<HTMLButtonElement>) {
    const previous = previousIndex.current;
    const option = Math.floor(Math.random() * (previous === null ? surprises.length : surprises.length - 1));
    const index = previous !== null && option >= previous ? option + 1 : option;
    previousIndex.current = index;
    event.currentTarget.focus({ preventScroll: true });
    showPlanReaction({ kind: "santa", ...surprises[index] });
  }

  return (
    <span className={styles.hanger}>
      <button type="button" className={styles.ornament} aria-label="Open Santa’s Christmas card" aria-haspopup="dialog" onClick={revealCard}>
        <Image src={ornamentSrc} alt="" width={137} height={240} unoptimized />
      </button>
    </span>
  );
}
