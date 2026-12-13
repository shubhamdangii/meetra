import { expect, test } from "@playwright/test";
import { whatsappDraftLink } from "../../src/lib/whatsapp-draft";
import { whatsappShareLink } from "../../src/lib/event-sharing";

const message = "Hey! 💚 Team Minglos here.\n🎟️ Your Plans & Passes:\n📅 14 December – 6 PM\n📍 Café | ₹199\n🗺️ https://example.invalid/?a=1&b=2\nSee you there! ✨ 👨‍👩‍👧‍👦 🇮🇳 नमस्ते";

test("direct WhatsApp approval and reminder draft preserves all Unicode and query punctuation", () => {
  const link = whatsappDraftLink(message, "919000000001");
  const url = new URL(link);
  expect(url.origin).toBe("https://api.whatsapp.com");
  expect(url.pathname).toBe("/send");
  expect(url.searchParams.get("phone")).toBe("919000000001");
  expect(url.searchParams.get("text")).toBe(message);
  expect(link).toContain("%F0%9F%92%9A");
  expect(link).not.toContain("%EF%BF%BD");
  expect([...url.searchParams.keys()]).toEqual(["phone", "text"]);
});

test("event sharing without a recipient keeps the chat picker and all emoji", () => {
  const url = new URL(whatsappShareLink(message));
  expect(url.origin).toBe("https://api.whatsapp.com");
  expect(url.pathname).toBe("/send");
  expect(url.searchParams.has("phone")).toBe(false);
  expect(url.searchParams.get("text")).toBe(message);
});
