import { expect, test } from "@playwright/test";

// Bug (3 Dec 2026): "A tree hydrated but some attributes of the server rendered HTML didn't match the client properties"
// on /events/ and /past/. React only prints this in development, so run it against the dev server:
//   BASE_URL=http://localhost:3000/meetra/ PW_CHANNEL=msedge npx playwright test hydration
const PAGES = ["", "events/", "past/", "swipe/", "saved/", "games/", "host/"];

for (const path of PAGES) {
  test(`no hydration mismatch on /${path}`, async ({ page }) => {
    const mismatches: string[] = [];
    page.on("console", (m) => { if (m.type() === "error" && /hydrat/i.test(m.text())) mismatches.push(m.text().slice(0, 300)); });
    await page.goto(path, { waitUntil: "networkidle" });
    await page.waitForTimeout(2500);
    expect(mismatches, mismatches.join("\n")).toEqual([]);
  });
}
