import { expect, test } from "@playwright/test";
import { bookingClosesAt, bookingState, type MeetEvent } from "../../src/lib/events";

test("seat requests close one hour before an event, regardless of a later saved deadline", () => {
  const start = Date.parse("2026-12-06T12:00:00.000Z");
  const event = { key: "x123", title: "Real meetup", verified: false,
    startInstant: new Date(start).toISOString(),
    endInstant: new Date(start + 2 * 60 * 60 * 1000).toISOString(),
    bookingClosesAt: new Date(start).toISOString(),
  } as unknown as MeetEvent;

  expect(bookingClosesAt(event).getTime()).toBe(start - 60 * 60 * 1000);
  expect(bookingState(event, start - 60 * 60 * 1000 - 1)).toBe("open");
  expect(bookingState(event, start - 60 * 60 * 1000)).toBe("closed");
  expect(bookingState(event, start)).toBe("ended");
});

test("a previously saved host cutoff is normalized to the one-hour rule", () => {
  const start = Date.parse("2026-12-06T12:00:00.000Z");
  const event = {
    startInstant: new Date(start).toISOString(),
    bookingClosesAt: new Date(start - 3 * 60 * 60 * 1000).toISOString(),
  } as unknown as MeetEvent;

  expect(bookingClosesAt(event).getTime()).toBe(start - 60 * 60 * 1000);
});
