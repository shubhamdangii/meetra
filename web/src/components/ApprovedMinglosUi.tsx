import Link from "next/link";
import type { CSSProperties } from "react";
import { responsiveImage } from "@/lib/responsive-images";
import styles from "./ApprovedMinglosUi.module.css";
import { type MeetEvent, bookingPriceText, bookingPriceLabel, cityName, hostLine, hasFreeBooking, priceLabel, fmtTime, fmtWhen, startsAt, endsAt } from "@/lib/events";

/** Public catalogue information only. The exact-location and pass gates stay in the booking flow. */
export function ticketFacts(e: MeetEvent) {
  const clean = (value?: string | null) => (value ?? "").replace(/\s+/g, " ").trim();
  const starts = startsAt(e), ends = endsAt(e);
  const preciseStart = e.startInstant && Number.isFinite(starts.getTime());
  const preciseEnd = e.endInstant && Number.isFinite(ends.getTime());
  const sameDay = Number.isFinite(starts.getTime()) && Number.isFinite(ends.getTime()) &&
    starts.toLocaleDateString("en-IN", { timeZone:"Asia/Kolkata" }) === ends.toLocaleDateString("en-IN", { timeZone:"Asia/Kolkata" });
  const start = preciseStart ? fmtTime(starts).toUpperCase() : clean(e.time);
  const end = preciseEnd ? (sameDay ? fmtTime(ends).toUpperCase() : fmtWhen(ends)) : clean(e.end);
  const city = cityName(e.city), area = clean(e.area);
  const text = clean(e.blurb);
  const snippet = text.length <= 104 ? text : text.slice(0, 101).replace(/\s+\S*$/, "") + "…";
  return {
    time: [start, end && end.toLowerCase() !== start.toLowerCase() ? end : ""].filter(Boolean).join(" – "),
    place: [area && area !== city ? area : "", city].filter(Boolean).join(" · "),
    host: hostLine(e),
    price: bookingPriceText(e),
    fee: bookingPriceLabel(e),
    listedFee: hasFreeBooking(e) ? "Venue expenses may apply" : priceLabel(e),
    audience: e.audience === "women" ? "Women only" : e.audience === "men" ? "Men only" : "",
    description: snippet,
  };
}

/** Original approved header wordmark. Its fixed outer box prevents nav layout shift. */
export function SplitWordmark({ animated = true }: { animated?: boolean }) {
  if (!animated) return <span className={styles.wordmark} data-minglos-wordmark role="img" aria-label="Minglos">minglos</span>;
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
  host?: string;
  fee?: string;
  audience?: string;
  description?: string;
  repeatDates?: string[];
  status: string;
  capacity?: number;
  open: boolean;
  href: string;
  mobileDetails: { when: string; venue: string; repeats: string[]; status: string };
};

/** Presentation only: preserve the exact public link and caller-computed booking status. */
export function TicketCard({ title, image, fallback, date, time, price, venue, host, fee, audience, description, repeatDates = [], status, capacity, open, href, mobileDetails }: TicketCardProps) {
  const repeats = [...new Set(repeatDates.map(date => date.trim()).filter(Boolean))];
  const planned = Number.isInteger(capacity) && (capacity ?? 0) > 0 && !status.includes("Planned for") && !status.includes("seats left") && open;
  return <Link prefetch={false} href={href} className={`week-event-link ${styles.ticket}`} data-ticket-card="week">
    <span className={`week-event-image ${styles.image}`} aria-hidden="true">
      {image ? <img src={image} {...responsiveImage(image, "(max-width: 639px) 26vw, 220px")} alt="" width={600} height={800} loading="lazy" decoding="async"/> : <span className={styles.fallback}>{fallback || "✦"}</span>}
    </span>
    <div className={styles.ticketBody} data-ticket-body>
      <div className={`week-event-copy ${styles.content}`}>
        <p className={styles.ticketTime} data-plan-time>{time}</p>
        <h4 className="week-event-title">{title}</h4>
      </div>
      <TicketDate date={date}/>
      <div className={styles.details} data-week-details>
        <p hidden style={{display:"none"}} data-week-mobile-meta title={[mobileDetails.when,price,mobileDetails.venue].filter(Boolean).join(" · ")}>
          <span aria-hidden="true" data-week-clock>◷</span><span data-week-when>{mobileDetails.when}</span>
          <span data-week-price>{" · "+price}</span>
          {mobileDetails.venue && <span data-week-venue>{" · "+mobileDetails.venue}</span>}
        </p>
        {!!mobileDetails.repeats.length && <p hidden style={{display:"none"}} data-week-mobile-repeat>Also {new Intl.ListFormat("en-IN",{style:"long",type:"conjunction"}).format(mobileDetails.repeats)}</p>}
        <span hidden style={{display:"none"}} data-week-mobile-status data-week-open={open?"true":"false"}>{mobileDetails.status}</span>
        <p className={`week-event-meta ${styles.meta}`} data-plan-place>{venue}</p>
        {host && <p className={styles.meta} data-plan-host>{host}{audience && ` · ${audience}`}</p>}
        {description && <p className={styles.description} data-plan-description>{description}</p>}
        <p className={styles.rate} data-plan-price><strong>{price}</strong>{fee && <span>{fee}</span>}</p>
        {!!repeats.length && <p className={styles.repeats} data-week-desktop-repeat>Also {repeats.join(", ")}</p>}
        <span className={`week-event-status ${styles.group}${open ? " taking" : ""}`}>{open && <span className={styles.statusDot} aria-hidden="true"/>}{status}{planned && ` · Planned for ${capacity}`}</span>
      </div>
    </div>
  </Link>;
}
