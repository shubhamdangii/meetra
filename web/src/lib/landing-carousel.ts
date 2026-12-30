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

/** Dates are Indian calendar offsets: today (0) through the following six days.
 * The caller supplies the selected city's published catalogue.
 */
export function landingWeekEvents(events: readonly MeetEvent[], now: number): MeetEvent[] {
  const seen = new Set<string>();
  return events.filter(event => event.day >= 0 && event.day <= 6 && isCurrentEvent(event, now))
    .sort((a,b) => a.day - b.day || +startsAt(a) - +startsAt(b))
    .filter(event => !seen.has(event.id) && (seen.add(event.id), true));
}

export type LandingDay = { day: number; date: Date; events: MeetEvent[] };

export function landingWeekDays(events: readonly MeetEvent[], now: number): LandingDay[] {
  const groups = new Map<number, LandingDay>();
  for (const event of landingWeekEvents(events, now)) {
    const group = groups.get(event.day);
    if (group) group.events.push(event);
    else groups.set(event.day, { day: event.day, date: event.date, events: [event] });
  }
  return [...groups.values()];
}

/** Homepage carousel is independent of search, filters and personal preferences.
 * Keep its existing ten-series cap, separate from the complete weekly list.
 */
export function landingCards(events: readonly MeetEvent[], now: number): LandingCard[] {
  const ranked = landingWeekEvents(events, now);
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
