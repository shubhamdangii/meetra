import { eventPhase, eventSeriesKey, isDiscoveryEvent, startsAt, type MeetEvent } from "./events";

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

const limit = 12;
export function landingCards(events: readonly MeetEvent[], now: number, fill: boolean): LandingCard[] {
  const order = { live: 0, upcoming: 1, ended: 2 } as const;
  const ranked = events.filter(isDiscoveryEvent).sort((a, b) =>
    order[eventPhase(a, now)] - order[eventPhase(b, now)] || +startsAt(a) - +startsAt(b));
  const distinct = new Set<string>();
  const cards: LandingCard[] = [];
  for (const event of ranked) {
    const key = eventSeriesKey(event);
    if (!distinct.has(key)) {
      distinct.add(key);
      cards.push({ id: event.id, kind: "event", title: event.title, event });
    }
    if (cards.length === limit) break;
  }
  if (!fill || cards.length === limit) return cards;
  const shownTypes = new Set(ranked.flatMap(e => [e.eventType, e.title].filter(Boolean).map(t => t!.toLowerCase())));
  const cityIdeas: LandingCard[] = ideas.filter(([title, type]) => !shownTypes.has(title.toLowerCase()) && !shownTypes.has(type.toLowerCase()))
    .map(([title, type, image]) => ({ id: `idea:${type}`, kind: "idea", title, type, image }));
  return [
    ...cards,
    ...cityIdeas.slice(0, limit - cards.length - 1),
    { id: "host", kind: "host", title: "Want to host?", type: "Life & Lunch", image: "boards-and-chai" },
  ];
}
