import { expect, test } from "@playwright/test";
import { bookingClosesAt, bookingState, type MeetEvent } from "../../src/lib/events";

const hour = 60 * 60 * 1000;
const start = Date.parse("2026-12-06T12:00:00.000Z");
const end = start + 2 * hour;
const event = {
  key: "x123", title: "Real meetup", startInstant: new Date(start).toISOString(),
  endInstant: new Date(end).toISOString(), price: 500, priceType: "per person",
} as MeetEvent;

test("paid bookings default to closing two hours before start", () => {
  expect(+bookingClosesAt(event)).toBe(start - 2 * hour);
  expect(bookingState(event, start - 2 * hour - 1)).toBe("open");
  expect(bookingState(event, start - 2 * hour)).toBe("closed");
  expect(bookingState(event, start)).toBe("closed");
  expect(bookingState(event, end)).toBe("ended");
});

test("free enrolment stays open until the event ends", () => {
  const free = { ...event, price: 0, priceType: "free" } as const;
  expect(+bookingClosesAt(free)).toBe(end);
  expect(bookingState(free, start)).toBe("open");
  expect(bookingState(free, end - 1)).toBe("open");
  expect(bookingState(free, end)).toBe("ended");
});

test("an earlier saved booking deadline still takes effect", () => {
  const saved = { ...event, bookingClosesAt: new Date(start - 3 * hour) };
  expect(+bookingClosesAt(saved)).toBe(start - 3 * hour);
  expect(bookingState(saved, start - 3 * hour)).toBe("closed");
});
