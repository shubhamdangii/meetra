import { test, expect } from "@playwright/test";
import sharp from "sharp";
import jsQR from "jsqr";
import { canCreateRegistrationPoster, registrationPoster, POSTER_WIDTH, POSTER_HEIGHT, type PosterEvent } from "../../src/lib/event-poster";
const event: PosterEvent = {
  plan_ref: "x123-ahmedabad-20261217", title: "Chugli Club & Chai", city_slug: "ahmedabad", area: "Sargasan",
  starts_at: "2026-12-17T16:00:00Z", ends_at: "2026-12-17T18:45:00Z", booking_closes_at: "2026-12-17T15:00:00Z",
  price: 0, price_type: "free", status: "approved", display_status: "active", is_active: true,
};
test("only approved, visible, still bookable events can be promoted", () => {
  const now = Date.parse("2026-12-17T14:00:00Z");
  expect(canCreateRegistrationPoster(event, now)).toBe(true);
  for (const changes of [{status:"draft"}, {status:"pending"}, {display_status:"completed"}, {display_status:"inactive"}, {display_status:"visibility_unknown"}, {status:"cancelled"}, {is_active:false}, {plan_ref:""}]) {
    expect(canCreateRegistrationPoster({...event,...changes},now)).toBe(false);
  }
  expect(canCreateRegistrationPoster(event,Date.parse(event.booking_closes_at))).toBe(false);
  const freeDuringEvent = {...event, booking_closes_at:event.ends_at};
  expect(canCreateRegistrationPoster(freeDuringEvent, Date.parse(event.starts_at))).toBe(true);
  expect(canCreateRegistrationPoster(freeDuringEvent, Date.parse(event.ends_at))).toBe(false);
});
test("A4 HD poster and standalone vector QR independently decode to the exact public event", async () => {
  const poster = registrationPoster(event, "https://minglos.in");
  expect(poster.url).toBe("https://minglos.in/event/?id=x123-ahmedabad-20261217");
  expect(poster.svg).toContain("Chugli Club &amp; Chai");
  expect(poster.svg).toContain("FREE BOOKING · ₹0");
  expect(poster.svg).toContain("9:30 pm");
  expect(poster.svg).toContain("18 Dec, 2026");
  expect(poster.svg).toContain("Approval required.");
  const image = sharp(Buffer.from(poster.svg));
  const meta = await image.metadata();
  expect([meta.width,meta.height]).toEqual([POSTER_WIDTH,POSTER_HEIGHT]);
  const {data,info} = await image.resize(1240).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(poster.url);
  const standalone = await sharp(Buffer.from(poster.qrSvg)).resize(500).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  expect(jsQR(new Uint8ClampedArray(standalone.data), standalone.info.width, standalone.info.height)?.data).toBe(poster.url);
});
test("unsafe markup is escaped; staging and paid event variants remain accurate", () => {
  const poster = registrationPoster({...event, title:'<script>alert(1)</script>', price:199, price_type:"estimate", area:"A & B"}, "https://example.test/staging/");
  expect(poster.svg).not.toContain("<script>");
  expect(poster.svg).toContain("&lt;script&gt;");
  expect(poster.svg).toContain("~₹199 · Estimated total");
  expect(poster.url).toContain("/staging/event/?id=");
  expect(poster.svg).toContain("A &amp; B");
});

test("long event title is retained and every date has its own QR", () => {
  const title = "A very long weekend meetup title for board games and friendly new conversations over coffee and chai";
  const first = registrationPoster({...event,title});
  const next = registrationPoster({...event,plan_ref:"x124-ahmedabad-20261218",title});
  expect(first.svg).not.toContain("…");
  expect(first.qrSvg).not.toBe(next.qrSvg);
  expect(registrationPoster({...event,audience:"women"}).svg).toContain("WOMEN-ONLY MEETUP");
});
