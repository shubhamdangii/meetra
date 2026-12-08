import { endsAt, type MeetEvent } from "./events";
export function reviewWindow(event: MeetEvent, now = Date.now()) {
  const end = endsAt(event).getTime();
  if (!Number.isFinite(end) || now < end) return "soon";
  if (now >= end + 30 * 864e5) return "closed";
  return "open";
}
