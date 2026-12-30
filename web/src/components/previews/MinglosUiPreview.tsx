import Link from "next/link";
import styles from "./MinglosUiPreview.module.css";

/** Standalone, deliberately not wired into the shared header yet. */
export function SplitWordmark() {
  return <span className={styles.wordmark} role="img" aria-label="Minglos">
    <span aria-hidden="true">min</span>
    <span className={styles.wordmarkSlot} aria-hidden="true">
      {["🎳", "🎸", "☕", "🎨"].map((symbol, index) =>
        <span key={symbol} className={styles.wordmarkElement} style={{ "--element-delay": `${index * 1.6}s` } as React.CSSProperties}>{symbol}</span>
      )}
    </span>
    <span aria-hidden="true">glos</span>
  </span>;
}

type TicketPreviewProps = {
  title: string;
  image: string;
  dateTime: string;
  price?: string;
  venue?: string;
  repeatDates?: string[];
  status?: string;
  capacity?: number;
  remainingSeats?: number;
  category?: string;
  href?: string;
};

const positiveInt = (value?: number) => Number.isInteger(value) && (value ?? 0) > 0;

/** Presentation-only; callers must supply confirmed event data. No booking or schedule changes. */
export function TicketPreview({ title, image, dateTime, price, venue, repeatDates = [], status, capacity, remainingSeats, category, href }: TicketPreviewProps) {
  const metadata = [dateTime, price, venue].filter(Boolean);
  const group = [status, positiveInt(capacity) ? `Planned for ${capacity}` : undefined].filter(Boolean);
  const validDates = [...new Set(repeatDates.map(date => date.trim()).filter(Boolean))];
  const repeats = validDates.length > 1 ? validDates.slice(0, -1).join(", ") + " and " + validDates.at(-1) : validDates[0];
  const details = <><div className={styles.image}><img src={image} alt="" width={136} height={136} loading="lazy" /></div>
    <div className={styles.content}>
      <h3>{title}</h3>
      <p className={styles.meta}><span className={styles.clock} aria-hidden="true"/> <span>{metadata.join(" · ")}</span></p>
      {repeats && <p className={styles.repeats}>Also {repeats}</p>}
      {!!group.length && <p className={styles.group}>{status && <span className={styles.statusDot} aria-hidden="true"/>}{group.join(" · ")}</p>}
      {(category || (positiveInt(remainingSeats) && (capacity === undefined || (remainingSeats ?? 0) <= capacity))) && <p className={styles.extra}>{[category, positiveInt(remainingSeats) && (capacity === undefined || (remainingSeats ?? 0) <= capacity) ? `${remainingSeats} seat${remainingSeats === 1 ? "" : "s"} left` : undefined].filter(Boolean).join(" · ")}</p>}
    </div>{href && <span className={styles.arrow} aria-hidden="true">→</span>}</>;
  return href ? <Link className={styles.ticket} href={href}>{details}</Link> : <article className={styles.ticket}>{details}</article>;
}
