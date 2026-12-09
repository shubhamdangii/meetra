import { bookingState, eventSeriesKey, startsAt, type MeetEvent } from "./events";

export function nextPlans(events: readonly MeetEvent[], now = Date.now()) {
  return events.filter(event => bookingState(event, now) === "open" && event.left > 0)
    .sort((first, second) => startsAt(first).getTime() - startsAt(second).getTime());
}

export function nextPlanAfterCancellation(events: readonly MeetEvent[], cancelled?: MeetEvent) {
  if (!cancelled) return undefined;
  const alternatives = nextPlans(events.filter(event => event.id !== cancelled.id && event.city === cancelled.city));
  return alternatives.find(event => eventSeriesKey(event) === eventSeriesKey(cancelled))
    ?? alternatives.find(event => event.cat === cancelled.cat)
    ?? alternatives[0];
}
