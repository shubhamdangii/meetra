import { test, expect, type Page } from "@playwright/test";

// Secret Santa game (/game/?id=secret-santa). Runs only in the browser, no database.
// Run: BASE_URL=http://localhost:3000/meetra/ npx playwright test -c playwright.smoke.config.ts secret-santa
const ALLOWED = ['Viewport argument key "interactive-widget" not recognized and ignored.'];
// `next dev` only: an older hydration warning on every game page (not from this game). Production builds never log it.
const DEV = /localhost:3000/.test(process.env.BASE_URL ?? "");
const devNoise = (t: string) => DEV && t.startsWith("A tree hydrated but some attributes");
// WebKit only: when a test reloads, Safari reports the requests it cut off (prefetch, sw.js, Supabase) as
// "<url> due to access control checks." It happens on every page of the site, not from this game.
const cutOff = (t: string) => / due to access control checks\.$/.test(t);
const watch = (page: Page) => {
  const errs: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && !ALLOWED.includes(m.text()) && !devNoise(m.text())) errs.push(m.text()); });
  page.on("pageerror", (e) => { if (!cutOff(e.message)) errs.push(`pageerror: ${e.message}`); });
  return errs;
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
const NAMES = ["Asha", "Bilal", "Chirag", "Divya", "Esha"];

/** Opens one name, reveals, reads the recipient, hides, and checks the name is gone from the page. */
async function look(page: Page, me: string, again = false) {
  await page.locator(".ss-name", { hasText: me }).click();
  if (again) { await expect(page.getByText(`${me} already looked`)).toBeVisible(); await page.getByRole("button", { name: `I'm ${me}, show again` }).click(); }
  else await page.getByRole("button", { name: `I'm ${me}, show me` }).click();
  const to = (await page.locator(".ss-reveal .gm-word").innerText()).trim();
  await page.getByRole("button", { name: "Got it, hide" }).click();
  await expect(page.locator(".ss-reveal")).toHaveCount(0);
  return to;
}

test("Secret Santa card on /games/ opens the game with how to play", async ({ page }, info) => {
  const errs = watch(page);
  await page.goto("games/", { waitUntil: "networkidle" });
  const row = page.locator(".party-row", { hasText: "Secret Santa" });
  await row.scrollIntoViewIfNeeded();
  await expect(row).toBeVisible();
  const ok = await row.locator("img").evaluate(async (i: HTMLImageElement) => { if (!i.complete) await new Promise((r) => i.addEventListener("load", r, { once: true })); return i.naturalWidth > 0; });
  expect(ok).toBe(true);
  await row.screenshot({ path: `test-results/santa/santa-card-${info.project.name}.png` });
  await row.click();
  await expect(page).toHaveURL(/game\/\?id=secret-santa/);
  await expect(page.getByRole("heading", { name: /Secret Santa/ })).toBeVisible();
  await page.getByText("How to play").click();
  await expect(page.getByText(/nobody gets their own name/i)).toBeVisible();
  await noSideScroll(page);
  expect(errs).toEqual([]);
});

test("Secret Santa full round: names, budget, theme, private reveals, refresh, new draw", async ({ page }, info) => {
  test.setTimeout(150_000);
  const errs = watch(page);
  await page.goto("game/?id=secret-santa", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.removeItem("mt-players"); localStorage.removeItem("mt-santa"); });
  await page.reload({ waitUntil: "networkidle" });
  const start = page.getByRole("button", { name: "▶ Start" });
  // Sad path: empty name does nothing, 2 names is not enough.
  await page.getByRole("button", { name: "+ Add" }).click();
  await expect(page.locator(".gm-names .pill")).toHaveCount(0);
  for (const n of NAMES.slice(0, 2)) { await page.getByLabel("Player name").fill(n); await page.getByRole("button", { name: "+ Add" }).click(); }
  await expect(start).toBeDisabled();
  for (const n of NAMES.slice(2)) { await page.getByLabel("Player name").fill(n); await page.getByRole("button", { name: "+ Add" }).click(); }
  await expect(start).toBeEnabled();
  await page.screenshot({ path: `test-results/santa/santa-1-names-${info.project.name}.png`, fullPage: true });
  await start.click();

  await page.getByLabel("Gift budget").fill("₹500");
  await page.getByRole("button", { name: "Handmade" }).click();
  await expect(page.getByLabel("Gift theme")).toHaveValue("Handmade");
  await page.screenshot({ path: `test-results/santa/santa-2-setup-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: /Draw names for 5/ }).dblclick(); // double tap must still give one draw
  await expect(page.locator(".ss-name")).toHaveCount(5);
  await expect(page.getByText("0 of 5 have looked")).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `test-results/santa/santa-3-list-${info.project.name}.png`, fullPage: true });

  // Back on the pass card shows nothing and does not count as looked.
  await page.locator(".ss-name", { hasText: "Asha" }).click();
  await expect(page.getByText("Nobody else look.")).toBeVisible();
  await expect(page.locator(".ss-reveal")).toHaveCount(0);
  await page.screenshot({ path: `test-results/santa/santa-4-pass-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "‹ Back" }).click();
  await expect(page.getByText("0 of 5 have looked")).toBeVisible();

  const got: Record<string, string> = {};
  await page.locator(".ss-name", { hasText: "Asha" }).click();
  await page.getByRole("button", { name: "I'm Asha, show me" }).click();
  await expect(page.getByText("Budget: ₹500")).toBeVisible();
  await expect(page.getByText("Theme: Handmade")).toBeVisible();
  await page.screenshot({ path: `test-results/santa/santa-5-reveal-${info.project.name}.png`, fullPage: true });
  got.Asha = (await page.locator(".ss-reveal .gm-word").innerText()).trim();
  await page.getByRole("button", { name: "Got it, hide" }).click();
  await expect(page.locator(".ss-reveal")).toHaveCount(0);
  await expect(page.getByText(got.Asha, { exact: true }).locator("xpath=ancestor::*[contains(@class,'ss-reveal')]")).toHaveCount(0);
  got.Bilal = await look(page, "Bilal");
  await expect(page.getByText("2 of 5 have looked")).toBeVisible();

  // Refresh mid-flow keeps the same draw and who has looked.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "▶ Start" }).click();
  await expect(page.getByText("2 of 5 have looked")).toBeVisible();
  expect(await look(page, "Asha", true)).toBe(got.Asha);

  for (const n of NAMES.slice(2)) got[n] = await look(page, n);
  await expect(page.getByText("Everyone knows their person")).toBeVisible();
  await page.screenshot({ path: `test-results/santa/santa-6-done-${info.project.name}.png`, fullPage: true });
  for (const n of NAMES) expect(got[n], `${n} drew themselves`).not.toBe(n);
  expect(new Set(Object.values(got)).size).toBe(5);
  expect(Object.values(got).sort()).toEqual([...NAMES].sort());

  // New draw asks first, then resets everyone.
  await page.getByRole("button", { name: "🔀 New draw" }).click();
  await page.getByRole("button", { name: "Keep this draw" }).click();
  await expect(page.locator(".ss-name")).toHaveCount(5);
  await page.getByRole("button", { name: "🔀 New draw" }).click();
  await page.getByRole("button", { name: "Yes, new draw" }).click();
  await expect(page.getByLabel("Gift budget")).toHaveValue("₹500");
  await page.getByRole("button", { name: /Draw names for 5/ }).click();
  await expect(page.getByText("0 of 5 have looked")).toBeVisible();
  expect(errs).toEqual([]);
  await page.evaluate(() => { localStorage.removeItem("mt-players"); localStorage.removeItem("mt-santa"); });
});

test("Secret Santa: 30 names is the cap, and 10 draws never give anyone themselves", async ({ page }, info) => {
  test.setTimeout(180_000);
  const errs = watch(page);
  const many = Array.from({ length: 30 }, (_, k) => `Player ${String(k + 1).padStart(2, "0")}`);
  await page.goto("game/?id=secret-santa", { waitUntil: "networkidle" });
  await page.evaluate((n) => { localStorage.setItem("mt-players", JSON.stringify(n)); localStorage.removeItem("mt-santa"); }, many);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByLabel("Player name")).toBeDisabled();
  await expect(page.getByText(/30 playing, that is the most/)).toBeVisible();
  await page.getByRole("button", { name: "▶ Start" }).click();
  await page.getByRole("button", { name: /Draw names for 30/ }).click();
  await expect(page.locator(".ss-name")).toHaveCount(30);
  await noSideScroll(page);
  await page.screenshot({ path: `test-results/santa/santa-7-thirty-${info.project.name}.png`, fullPage: true });
  // Read the saved draws straight from this phone's storage: 10 fresh draws, none may point at itself.
  for (let r = 0; r < 10; r++) {
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem("mt-santa") ?? "null") as { to: number[] });
    expect(d.to.length).toBe(30);
    expect(d.to.filter((t, k) => t === k)).toEqual([]);
    expect(new Set(d.to).size).toBe(30);
    await page.getByRole("button", { name: "🔀 New draw" }).click();
    await page.getByRole("button", { name: "Yes, new draw" }).click();
    await page.getByRole("button", { name: /Draw names for 30/ }).click();
  }
  // 31st name is refused by the setup screen.
  await page.evaluate((n) => { localStorage.setItem("mt-players", JSON.stringify([...n, "Player 31"])); localStorage.removeItem("mt-santa"); }, many);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByText(/Too many names, 30 at most/)).toBeVisible();
  await expect(page.getByRole("button", { name: "▶ Start" })).toBeDisabled();
  expect(errs).toEqual([]);
  await page.evaluate(() => { localStorage.removeItem("mt-players"); localStorage.removeItem("mt-santa"); });
});

test("Secret Santa: 18-letter names fit the phone, a broken save is ignored, double taps do not skip a step", async ({ page }) => {
  const errs = watch(page);
  const long = ["Abcdefghijklmnopqr", "Bcdefghijklmnopqrs", "Cdefghijklmnopqrst"];
  await page.goto("game/?id=secret-santa", { waitUntil: "networkidle" });
  // A save that points a person at themselves and has no "seen" list must not be used.
  await page.evaluate((n) => { localStorage.setItem("mt-players", JSON.stringify(n)); localStorage.setItem("mt-santa", JSON.stringify({ names: n, to: [0, 1], budget: "₹200", theme: "" })); }, long);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "▶ Start" }).click();
  await expect(page.getByLabel("Gift budget")).toHaveValue("₹200");
  await page.getByRole("button", { name: /Draw names for 3/ }).dblclick();
  await expect(page.getByText("0 of 3 have looked")).toBeVisible();
  await expect(page.getByText("Nobody else look.")).toHaveCount(0);
  await noSideScroll(page);
  await page.locator(".ss-name", { hasText: long[0] }).click();
  await expect(page.getByText("Nobody else look.")).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `test-results/santa/santa-8-long-pass-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: `I'm ${long[0]}, show me` }).dblclick();
  await expect(page.locator(".ss-reveal")).toBeVisible();
  const to = (await page.locator(".ss-reveal .gm-word").innerText()).trim();
  expect(to).not.toBe(long[0]);
  await noSideScroll(page);
  await page.screenshot({ path: `test-results/santa/santa-9-long-reveal-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Got it, hide" }).click();
  await page.locator(".ss-name", { hasText: long[0] }).click();
  await expect(page.getByText(`${long[0]} already looked`)).toBeVisible();
  await noSideScroll(page);
  expect(errs).toEqual([]);
  await page.evaluate(() => { localStorage.removeItem("mt-players"); localStorage.removeItem("mt-santa"); });
});
