import { expect, test } from "@playwright/test";
import { publicEventMetadata, type PublicEventSeo } from "../../src/lib/event-seo.server";

const event = {
  name: "BollyTech · Pre New Year Party", city: "Bhilwara", citySlug: "bhilwara", segment: "bollytech-pre-new-year-party",
  dateLabel: "26 Dec 2026", description: "A pre-New Year party.", path: "/e/bhilwara/bollytech-pre-new-year-party/",
  image: "https://minglos.in/images/events/bollytech-bhilwara-20261226/cover.webp", lastModified: null,
  ended: false, price: 999,
} as PublicEventSeo;

test("BollyTech shares the new dedicated poster without changing the event cover", () => {
  const metadata = publicEventMetadata(event);
  const images = metadata.openGraph.images;
  expect(images[0].url).toMatch(/\/images\/event-posters\/bollytech-bhilwara-20261226-share\.jpg\?v=/);
  expect(metadata.twitter.images[0].url).toBe(images[0].url);
  expect(images[0]).toMatchObject({width: 1200, height: 630, type: "image/jpeg"});
  expect(event.image).toContain("/cover.webp");
});

test("other events and rescheduled or ended events keep the standard share images", () => {
  for (const other of [{...event, citySlug: "jaipur"}, {...event, segment: "another-event"}, {...event, dateLabel: "27 Dec 2026"}, {...event, ended: true}]) {
    expect(publicEventMetadata(other).openGraph.images[0].url).toMatch(/\/e\/[^/]+\/share\.jpg\?v=/);
  }
});
