import { expect, test } from "@playwright/test";
import { eventShareContent, publicEventLink, whatsappShareLink, shareEventText, copyShareText } from "../../src/lib/event-sharing";
import type { MeetEvent } from "../../src/lib/events";

const e = { id: "x12-ahmedabad-20261213", title: "Board Games & Chai 🎲", date: new Date(2026,11,13), time: "6 pm", end: "8 pm", area: "Sargasan", city: "ahmedabad", price: 0, priceType: "free" } as MeetEvent;

test("share text contains event info and one exact event URL", () => {
  const p = eventShareContent(e, "https://minglos.in");
  expect(p.url).toBe("https://minglos.in/event/?id=x12-ahmedabad-20261213");
  expect(p.text).toContain(e.title);
  expect(p.text).toContain("Sun 13 Dec 2026 · 6 pm – 8 pm");
  expect(p.text).toContain("Sargasan");
  expect(p.text).toContain("Free booking · Venue expenses may apply");
  expect(p.text).not.toContain("₹0");
  expect(p.text.split(p.url)).toHaveLength(2);
  expect(p.text.endsWith(p.url)).toBe(true);
  expect(new URL(whatsappShareLink(p.text)).searchParams.get("text")).toBe(p.text);
});

test("staging preserves base path; ref is encoded and paid events have the correct price", () => {
  const p = eventShareContent({ ...e, price: 199, priceType: "reservation" }, "https://shubhamdangii.github.io/meetra-staging/");
  expect(p.url).toBe("https://shubhamdangii.github.io/meetra-staging/event/?id=x12-ahmedabad-20261213");
  expect(p.text).toContain("₹199 · per person · Pay after approval");
  expect(publicEventLink("event & test?", "https://minglos.in/")).toBe("https://minglos.in/event/?id=event%20%26%20test%3F");
});

test("native share includes the direct URL in the actual text, not a separate field", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis,"navigator");
  let sent: unknown;
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{share: async (data: unknown) => { sent=data; }}});
  try {
    const {text} = eventShareContent(e);
    expect(await shareEventText(text)).toBe("shared");
    expect(sent).toEqual({text});
  } finally { if(descriptor) Object.defineProperty(globalThis,"navigator",descriptor); else Reflect.deleteProperty(globalThis,"navigator"); }
});

test("unsupported or rejecting native share falls back to copying full text; cancel does not copy", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis,"navigator");
  const writes:string[] = [], text=eventShareContent(e).text;
  const clipboard={writeText:async (s:string)=>{writes.push(s);}};
  try {
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard}});
    expect(await shareEventText(text)).toBe("copied");
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard,share:async()=>{throw Error("Not supported");}}});
    expect(await shareEventText(text)).toBe("copied");
    Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard,share:async()=>{throw Object.assign(Error("Cancelled"),{name:"AbortError"});}}});
    expect(await shareEventText(text)).toBe("cancelled");
    expect(writes).toEqual([text,text]);
    expect(await copyShareText(publicEventLink(e))).toBe(true);
    expect(writes[2]).toBe(publicEventLink(e));
  } finally { if(descriptor) Object.defineProperty(globalThis,"navigator",descriptor); else Reflect.deleteProperty(globalThis,"navigator"); }
});
