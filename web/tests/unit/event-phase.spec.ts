import { expect, test } from "@playwright/test";
import { eventPhase, type MeetEvent } from "../../src/lib/events";

test("event phase follows the scheduled start and end boundaries", () => {
  const start = Date.parse("2026-12-06T12:00:00.000Z");
  const end = Date.parse("2026-12-06T14:00:00.000Z");
  const event = { startInstant: new Date(start).toISOString(), endInstant: new Date(end).toISOString() } as MeetEvent;

  expect(eventPhase(event, start - 1)).toBe("upcoming");
  expect(eventPhase(event, start)).toBe("live");
  expect(eventPhase(event, end - 1)).toBe("live");
  expect(eventPhase(event, end)).toBe("ended");
});
