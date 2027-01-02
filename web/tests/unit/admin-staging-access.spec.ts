import { test, expect } from "@playwright/test";
import { canUseStagingQaAdmin } from "../../src/components/admin/staging-access";

const stage = "https://xzpujadspyhrtassekkd.supabase.co";
const main = "https://eqzwolwhecotwiphmjrd.supabase.co";

test("only the two eligible staging QA admins can use password-only QA access while enforcement is off", () => {
  for (const email of ["qa-a@example.invalid", "qa-s@example.invalid"]) {
    expect(canUseStagingQaAdmin(true, stage, email, true, false)).toBe(true);
    expect(canUseStagingQaAdmin(false, stage, email, true, false)).toBe(false);
    expect(canUseStagingQaAdmin(true, main, email, true, false)).toBe(false);
    expect(canUseStagingQaAdmin(true, stage, email, true, true)).toBe(false);
    expect(canUseStagingQaAdmin(true, stage, email, true, undefined)).toBe(false);
    expect(canUseStagingQaAdmin(true, stage, email, false, false)).toBe(false);
    expect(canUseStagingQaAdmin(true, stage, email, undefined, false)).toBe(false);
  }
  for (const email of [undefined, "qa-u@example.invalid", "qa-h@example.invalid", "other@example.invalid"]) {
    expect(canUseStagingQaAdmin(true, stage, email, true, false)).toBe(false);
  }
});
