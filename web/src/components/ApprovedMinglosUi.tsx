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

type TicketCardProps = {
  title: string;
  image?: string | null;
  fallback?: string;
  dateTime: string;
  price: string;
  venue?: string;
  repeatDates?: string[];
  status: string;
  capacity?: number;
  open: boolean;
  href: string;
};

/** Presentation only: preserve the exact public link and caller-computed booking status. */
export function TicketCard({ title, image, fallback, dateTime, price, venue, repeatDates = [], status, capacity, open, href }: TicketCardProps) {
  const repeats = [...new Set(repeatDates.map(date => date.trim()).filter(Boolean))];
  const planned = Number.isInteger(capacity) && (capacity ?? 0) > 0 && !status.includes("Planned for") && !status.includes("seats left") && open;
  return <Link prefetch={false} href={href} className={`week-event-link ${styles.ticket}`} data-ticket-card="week">
    <span className={`week-event-image ${styles.image}`} aria-hidden="true">
      {image ? <img src={image} {...responsiveImage(image, "(max-width: 639px) 24vw, 122px")} alt="" width={600} height={800} loading="lazy" decoding="async"/> : <span className={styles.fallback}>{fallback || "✦"}</span>}
    </span>
    <div className={`week-event-copy ${styles.content}`}>
      <h4 className="week-event-title">{title}</h4>
      <p className={`week-event-meta ${styles.meta}`}><span className={styles.clock} aria-hidden="true"/><span>{[dateTime, price, venue].filter(Boolean).join(" · ")}</span></p>
      {!!repeats.length && <p className={styles.repeats}>Also {repeats.join(", ")}</p>}
      <span className={`week-event-status ${styles.group}${open ? " taking" : ""}`}>{open && <span className={styles.statusDot} aria-hidden="true"/>}{status}{planned && ` · Planned for ${capacity}`}</span>
    </div>
    <span className={styles.arrow} aria-hidden="true">→</span>
  </Link>;
}
