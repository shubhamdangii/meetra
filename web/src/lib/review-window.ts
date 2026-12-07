import { endsAt, startsAt, type MeetEvent } from "./events";
export function reviewWindow(event: MeetEvent, checkedIn?: string | null, now = Date.now()) {
  const checked = checkedIn ? Date.parse(checkedIn) : NaN;
  const cutoffBase = Number.isFinite(checked) ? checked : endsAt(event).getTime();
  if (now < startsAt(event).getTime() + 30 * 60e3) return "soon";
  if (now >= cutoffBase + 30 * 864e5) return "closed";
  return "open";
}
