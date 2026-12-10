import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import styles from "./diary.module.css";

export const metadata: Metadata = pageMeta({
  title: "Goransh Live · Bhilwara",
  description: "The Minglos event diary for Goransh Live in Bhilwara.",
  path: "/past/goransh-live/",
});

const chapters: { title: string; clip?: { src: string; captions: string; poster?: string } }[] = [
  { title: "Before the first note" },
  { title: "The crowd takes over" },
  { title: "One last song" },
];

export default function GoranshLiveDiary() {
  return (
    <article className={`wrap ${styles.diary}`}>
      <Link className={styles.back} href="/past/">‹ Past experiences</Link>
      <header className={styles.cover}>
        <p>Bhilwara · Event diary</p>
        <h1>Goransh <em>Live.</em></h1>
      </header>
      <div className={styles.pages}>
        {!chapters.some(chapter => chapter.clip) && <p className={styles.pending}>Event clips haven’t been published yet. Check back for the event diary.</p>}
        {chapters.filter(chapter => !!chapter.clip).map(({ title, clip }, index) => (
          <section className={styles.chapter} key={title} aria-labelledby={`goransh-${index}`}>
            <h2 id={`goransh-${index}`}><span aria-hidden="true">0{index + 1}</span>{title}</h2>
            {clip && <video controls playsInline preload="metadata" poster={clip.poster} src={clip.src} aria-label={title}><track kind="captions" src={clip.captions} srcLang="en" label="English" /></video>}
          </section>
        ))}
      </div>
    </article>
  );
}
