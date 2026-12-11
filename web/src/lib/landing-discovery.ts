import { bookingState, hostNames, type MeetEvent } from "./events";

/** Laptop homepage filters use the same city-relative dates and booking cutoff as Explore. */
export function filterLandingEvents(events: readonly MeetEvent[], today: Date, now: number, query: string, category: string, when: string, includeNonBookable = false) {
  const sat = (6 - today.getDay() + 7) % 7;
  const sun = today.getDay() === 0 ? 0 : sat + 1;
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return events.filter(e => {
    const dateMatches = when === "all" || (when === "today" ? e.day === 0
      : when === "tomorrow" ? e.day === 1
      : when === "weekend" ? (e.day === sat || e.day === sun) && e.day <= 6
      : when === "week" ? e.day <= 6 : when === "next" && e.day > 6 && e.day <= 13);
    return (includeNonBookable || bookingState(e, now) === "open") && dateMatches &&
      (category === "all" || e.cat === category) &&
      terms.every(t => (e.title + " " + e.area + " " + hostNames(e) + " " + e.cat).toLowerCase().includes(t));
  });
}
