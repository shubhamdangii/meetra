import { expect, test } from "@playwright/test";
import { incomingMessages, indianPhone, parseLoginMessage, validStage, validId, validSecret, STAGE_REF, validSignature } from "../../../supabase/functions/_shared/wa-auth-policy";
import { validWaRequest } from "../../src/lib/whatsapp-login";
const code = "3".repeat(32), secret = "a".repeat(64);
const payload = (from = "919876543210", text = "MINGLOS LOGIN " + code, recipient = "1234") => ({
  object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: {
    metadata: { phone_number_id: recipient }, messages: [{ type: "text", from, timestamp: "1797091200", text: { body: text } }],
  }}] }],
});
test("validates Indian phone and rejects malformed numbers", () => {
  expect(indianPhone("9876543210")).toBe("919876543210");
  expect(indianPhone("+919876543210")).toBe("919876543210");
  for (const invalid of [123, "1234567890", "98765432100", "abc9876543210", "+12124567890"]) expect(indianPhone(invalid)).toBeNull();
});
test("only the exact unpredictable login message is accepted", () => {
  expect(parseLoginMessage("MINGLOS LOGIN " + code)).toBe(code);
  for (const invalid of ["LOGIN 123456", "MINGLOS LOGIN " + code + "!", "prefix MINGLOS LOGIN " + code, "MINGLOS LOGIN " + code + "\n"]) expect(parseLoginMessage(invalid)).toBeNull();
});
test("parse only text messages from configured Meta recipient", () => {
  expect(incomingMessages(payload(), "1234")).toEqual([{ from: "919876543210", code, timestamp: new Date(1797091200000).toISOString() }]);
  expect(incomingMessages(payload("bad"), "1234")).toEqual([]);
  expect(incomingMessages(payload(undefined, "LOGIN 123456"), "1234")).toEqual([]);
  expect(incomingMessages(payload(undefined, undefined, "999"), "1234")).toEqual([]);
  expect(incomingMessages({ entry: [] }, "1234")).toEqual([]);
});
test("functions cannot enable on production or an unrelated Supabase project", () => {
  expect(validStage("https://" + STAGE_REF + ".supabase.co", STAGE_REF, "https://shubhamdangii.github.io")).toBe(true);
  expect(validStage("https://eqzwolwhecotwiphmjrd.supabase.co", "eqzwolwhecotwiphmjrd", "https://shubhamdangii.github.io")).toBe(false);
  expect(validStage("https://other.supabase.co", "other", "https://example.com")).toBe(false);
  expect(validStage("https://" + STAGE_REF + ".supabase.co", STAGE_REF, "https://minglos.in")).toBe(false);
});
test("browser rejects expired, legacy and tampered challenges", () => {
  const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", waNumber = "+15556442773";
  const r = { id, secret, code, waNumber, waLink: "https://wa.me/15556442773?text=" + encodeURIComponent("MINGLOS LOGIN " + code), expiresAt: new Date(Date.now() + 100000).toISOString() };
  expect(validWaRequest(r)).toBe(true);
  expect(validId(id)).toBe(true); expect(validSecret(secret)).toBe(true);
  expect(validSecret("123456")).toBe(false);
  expect(validWaRequest({...r, expiresAt: new Date(0).toISOString()})).toBe(false);
  expect(validWaRequest({...r, waLink: "https://evil.example/"})).toBe(false);
  expect(validWaRequest({...r, code: "123456"})).toBe(false);
});

import { createHmac } from "node:crypto";
test("signed webhook rejects body tampering, wrong key, missing or malformed signature", async () => {
  const raw = JSON.stringify(payload()), key = "fixture-app-secret";
  const sig = "sha256=" + createHmac("sha256", key).update(raw).digest("hex");
  expect(await validSignature(raw, sig, key)).toBe(true);
  expect(await validSignature(raw + " ", sig, key)).toBe(false);
  expect(await validSignature(raw, sig, "wrong")).toBe(false);
  expect(await validSignature(raw, "", key)).toBe(false);
  expect(await validSignature(raw, sig + "\n", key)).toBe(false);
});
