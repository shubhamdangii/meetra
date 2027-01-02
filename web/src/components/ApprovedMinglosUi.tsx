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

/** Keep the M-i overlap on the left of the original activity slot. Its fixed outer box prevents nav layout shift. */
export function SplitWordmark({ animated = true }: { animated?: boolean }) {
  const sprite = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/images/brand/wordmark-motion.webp";
  return <span className={styles.wordmark} data-minglos-wordmark role="img" aria-label="Minglos">
    <svg className={styles.min} viewBox="0 -3 324 215" aria-hidden="true" focusable="false">
      <g fill="currentColor"><path d="M214 59H252V72C258 62 270 56 285 56C310 56 322 72 322 98V157H282V104C282 94 278 89 269 89C260 89 254 95 254 106V157H214Z"/>
      <path d="M179.777 59H207V157H192.695Z"/>
      <path fill="#FFD23B" d="M173.321 10.019A21.7 21.7 0 1 1 177.963 45.239Z"/>
      <path transform="rotate(-7.5 95 99)" d="M12 18H64L96 79L127 18H178V174H131V94L107 138H84L59 94V174H12Z"/></g>
    </svg>
    {animated && <span className={styles.wordmarkSlot} data-wordmark-slot aria-hidden="true">
      {["0% 0%", "100% 0%", "0% 100%", "100% 100%"].map((position, index) =>
        <span key={position} className={styles.wordmarkElement} data-wordmark-icon style={{ "--element-delay": `${index * 1.05}s`, "--art-position": position, "--art-image": `url("${sprite}")` } as CSSProperties} />
      )}
    </span>}
    <svg className={styles.glos} viewBox="324 -3 378 215" aria-hidden="true" focusable="false">
      <g fillRule="evenodd" fill="currentColor"><path d="M400 59H439V144C439 183 416 202 380 202C360 202 343 197 330 187L345 161C355 168 366 172 378 172C394 172 401 165 401 151V146C393 154 384 157 371 157C346 157 326 136 326 107C326 77 346 56 371 56C384 56 394 61 400 69Z M401 107C401 96 394 88 383 88C372 88 365 96 365 107C365 118 372 125 383 125C394 125 401 118 401 107Z"/>
      <path d="M446 21H487V157H446Z"/>
      <path d="M549 56C583 56 607 78 607 108C607 138 582 160 549 160C516 160 491 138 491 108C491 78 516 56 549 56Z M549 88C538 88 530 96 530 108C530 119 538 128 549 128C560 128 568 119 568 108C568 96 560 88 549 88Z"/>
      <path d="M651 160C633 160 615 155 603 146L617 122C630 130 642 134 654 134C659 134 662 132 662 129C662 125 657 124 642 120C621 115 608 108 608 89C608 68 625 56 652 56C669 56 685 60 698 68L685 92C674 86 663 82 652 82C647 82 644 84 644 87C644 90 650 92 664 95C687 101 698 108 698 126C698 147 680 160 651 160Z"/></g>
    </svg>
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
  const planned = Number.isInteger(capacity) && (capacity ?? 0) > 0 && !status.includes("spots total") && !status.includes("seats left") && !status.includes("waitlist") && open;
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
        <span className={`week-event-status ${styles.group}${open ? " taking" : ""}`}>{open && <span className={styles.statusDot} aria-hidden="true"/>}{status}{planned && ` · ${capacity} spots total`}</span>
      </div>
    </div>
  </Link>;
}
