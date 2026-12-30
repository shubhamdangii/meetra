import Link from "next/link";
import type { CSSProperties } from "react";
import { responsiveImage } from "@/lib/responsive-images";
import styles from "./ApprovedMinglosUi.module.css";

/** Original approved header wordmark. Its fixed outer box prevents nav layout shift. */
export function SplitWordmark() {
  const sprite = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/brand/wordmark-motion.webp";
  return <span className={styles.wordmark} data-minglos-wordmark role="img" aria-label="Minglos">
    <span aria-hidden="true">min</span>
    <span className={styles.wordmarkSlot} data-wordmark-slot aria-hidden="true">
      {["0% 0%", "100% 0%", "0% 100%", "100% 100%"].map((position, index) =>
        <span key={position} className={styles.wordmarkElement} data-wordmark-icon style={{ "--element-delay": `${index * 1.05}s`, "--art-position": position, "--art-image": `url("${sprite}")` } as CSSProperties} />
      )}
    </span>
    <span aria-hidden="true">glos</span>
  </span>;
}

/** A calendar date in its own visual stub, using the same event date as the existing schedule. */
export function TicketDate({ date }: { date: Date }) {
  const month = new Intl.DateTimeFormat("en-IN", { month: "short" }).format(date);
  const day = date.getDate();
  const year = date.getFullYear();
  const calendarDate = [year, String(date.getMonth() + 1).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
  return <time className={styles.date} data-ticket-date dateTime={calendarDate} aria-label={`${day} ${month} ${year}`}>
    <span>{month}</span><strong>{day}</strong><span>{year}</span>
  </time>;
}

type TicketCardProps = {
  title: string;
  image?: string | null;
  fallback?: string;
  date: Date;
  time: string;
  price: string;
  venue?: string;
  repeatDates?: string[];
  status: string;
  capacity?: number;
  open: boolean;
  href: string;
};

/** Presentation only: preserve the exact public link and caller-computed booking status. */
export function TicketCard({ title, image, fallback, date, time, price, venue, repeatDates = [], status, capacity, open, href }: TicketCardProps) {
  const repeats = [...new Set(repeatDates.map(date => date.trim()).filter(Boolean))];
  const planned = Number.isInteger(capacity) && (capacity ?? 0) > 0 && !status.includes("Planned for") && !status.includes("seats left") && open;
  return <Link prefetch={false} href={href} className={`week-event-link ${styles.ticket}`} data-ticket-card="week">
    <span className={`week-event-image ${styles.image}`} aria-hidden="true">
      {image ? <img src={image} {...responsiveImage(image, "(max-width: 639px) 26vw, 220px")} alt="" width={600} height={800} loading="lazy" decoding="async"/> : <span className={styles.fallback}>{fallback || "✦"}</span>}
    </span>
    <div className={styles.ticketBody} data-ticket-body>
      <div className={`week-event-copy ${styles.content}`}>
        <p className={styles.ticketTime}>{time}</p>
        <h4 className="week-event-title">{title}</h4>
        <p className={`week-event-meta ${styles.meta}`}>{[price, venue].filter(Boolean).join(" · ")}</p>
        {!!repeats.length && <p className={styles.repeats}>Also {repeats.join(", ")}</p>}
        <span className={`week-event-status ${styles.group}${open ? " taking" : ""}`}>{open && <span className={styles.statusDot} aria-hidden="true"/>}{status}{planned && ` · Planned for ${capacity}`}</span>
      </div>
      <TicketDate date={date}/>
    </div>
  </Link>;
}
