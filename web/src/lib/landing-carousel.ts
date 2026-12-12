import { tribeScore, isSoloEvent, validTribes } from "./tribes";
import { DISCOVER_TYPES, eventPhase, eventSeriesKey, isDiscoveryEvent, startsAt, type MeetEvent } from "./events";

export type LandingCard =
  | { id: string; kind: "event"; title: string; event: MeetEvent }
  | { id: string; kind: "idea" | "host"; title: string; type: string; image?: string };

const ideas = [
  ["Boards & Chai", "Boards & Chai", "boards-and-chai"],
  ["Book Swap", "Book Swap", "book-swap"],
  ["Cake Painting", "Cake Painting", "cake-painting"],
  ["Pottery & Chai", "Pottery & Chai", "pottery-and-chai"],
  ["Street Food Walk", "Street Food Walk"],
  ["Sunday Breakfast Club", "Sunday Breakfast Club"],
  ["Karaoke Chaos", "Karaoke Chaos"],
  ["Sketch Walk", "Sketch Walk"],
  ["Mafia Night", "Mafia Night"],
  ["Sunrise Trek", "Sunrise Trek"],
  ["Pickleball & Dinner", "Pickleball & Dinner"],
  ["Stargazing Trip", "Stargazing Trip"],
] as const;

const minimumCards = 12;
const maximumEvents = 15;

export function landingCardTone(card: LandingCard, now: number): "live" | "color" | "muted" {
  if (card.kind !== "event") return "muted";
  const phase = eventPhase(card.event, now);
  return phase === "live" ? "live" : phase === "upcoming" ? "color" : "muted";
}

export function landingCards(events: readonly MeetEvent[], now: number, fill: boolean, interests: string[] = []): LandingCard[] {
  const prefs = validTribes(interests);
  const order = { live: 0, upcoming: 1, ended: 2 } as const;
  const ranked = events.filter(event => isDiscoveryEvent(event) && eventPhase(event, now) !== "ended").sort((a, b) =>
    order[eventPhase(a, now)] - order[eventPhase(b, now)] || (prefs.length ? tribeScore(b.cat, isSoloEvent(b), prefs) - tribeScore(a.cat, isSoloEvent(a), prefs) : 0) || +startsAt(a) - +startsAt(b));
  const distinct = new Set<string>();
  const cards: LandingCard[] = [];
  for (const event of ranked) {
    const key = eventSeriesKey(event);
    if (!distinct.has(key)) {
      distinct.add(key);
      cards.push({ id: event.id, kind: "event", title: event.title, event });
    }
    if (cards.length === maximumEvents) break;
  }
  if (!fill || cards.length >= minimumCards) return cards;
  const shownTypes = new Set(ranked.flatMap(e => [e.eventType, e.title].filter(Boolean).map(t => t!.toLowerCase())));
  const ideasByType = new Map<string, LandingCard>();
  for (const [title, type, image] of ideas) {
    if (!shownTypes.has(type.toLowerCase())) ideasByType.set(type.toLowerCase(), { id: `idea:${type}`, kind: "idea", title, type, image });
  }
  for (const type of DISCOVER_TYPES) {
    const key = type.toLowerCase();
    if (!shownTypes.has(key) && !ideasByType.has(key)) ideasByType.set(key, { id: `idea:${type}`, kind: "idea", title: type, type });
    if (ideasByType.size >= minimumCards) break;
  }
  return [
    ...cards,
    ...[...ideasByType.values()].slice(0, minimumCards - cards.length - 1),
    { id: "host", kind: "host", title: "Want to host?", type: "Life & Lunch", image: "boards-and-chai" },
  ];
}
