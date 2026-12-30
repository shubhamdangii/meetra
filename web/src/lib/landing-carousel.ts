import { eventPhase, eventSeriesKey, isDiscoveryEvent, startsAt, type MeetEvent } from "./events";

export type LandingCard = { id: string; kind: "event"; title: string; event: MeetEvent };

const carouselSize = 10;

const isCurrentEvent = (event: MeetEvent, now: number) =>
  isDiscoveryEvent(event) && eventPhase(event, now) !== "ended";

/** The request section depends on every published occurrence in the selected city. */
export function shouldShowRequestPlan(events: readonly MeetEvent[], now: number): boolean {
  return new Set(events.filter(event => isCurrentEvent(event, now)).map(event => event.id)).size <= 3;
}

export function landingCardTone(card: LandingCard, now: number): "live" | "color" | "muted" {
  const phase = eventPhase(card.event, now);
  return phase === "live" ? "live" : phase === "upcoming" ? "color" : "muted";
}

/** The homepage carousel is independent of search, filters and personal preferences.
 * Dates are city-calendar offsets: today (0) through the following six days.
 */
export function landingCards(events: readonly MeetEvent[], now: number): LandingCard[] {
  const ranked = events.filter(event => event.day >= 0 && event.day <= 6 && isCurrentEvent(event, now))
    .sort((a, b) => +startsAt(a) - +startsAt(b));
  const distinct = new Set<string>();
  const cards: LandingCard[] = [];
  for (const event of ranked) {
    const key = eventSeriesKey(event);
    if (!distinct.has(key)) {
      distinct.add(key);
      cards.push({ id: event.id, kind: "event", title: event.title, event });
    }
    if (cards.length === carouselSize) break;
  }
  return cards;
}
