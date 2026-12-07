import { test, expect, settle, stateFile } from "./fixtures";
import fs from "node:fs";

// The event pipeline on the admin dashboard has 6 steps (Draft, Pending approval, Active, Inactive, Completed, Cancelled).
// All six must sit on ONE row on every device, so "Cancelled" never wraps alone, and nothing may scroll sideways.
test.describe("admin dashboard pipeline layout", () => {
  test.use({ storageState: stateFile("admin") });
  test("six pipeline steps on one row, Inactive step present (screenshot per device)", async ({ page }, info) => {
    await page.goto("admin/"); await settle(page, 3500);
    const pipe = page.locator(".dash-pipe");
    await pipe.scrollIntoViewIfNeeded();
    await expect(pipe.locator("li")).toHaveCount(6);
    await expect(pipe.locator("li").filter({ hasText: "Inactive" })).toHaveCount(1);
    const tops = await pipe.locator("li").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size, `pipeline steps must share one row, tops: ${tops.join(",")}`).toBe(1);
    const cancelled = await pipe.locator("li").last().innerText();
    expect(cancelled).toMatch(/Cancelled/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    fs.mkdirSync("test-results/screens", { recursive: true });
    await page.locator(".dash-panel").filter({ has: pipe }).screenshot({ path: `test-results/screens/dashboard-pipeline-${info.project.name}.png` });
    await page.screenshot({ path: `test-results/screens/dashboard-full-${info.project.name}.png`, fullPage: true });
  });
});

test.describe("admin dashboard navigation", () => {
  test.use({ storageState: stateFile("admin") });

  for (const view of ["Upcoming", "Seat requests"]) {
    test(`${view} keeps the dashboard filters after refresh and Back restores the dashboard`, async ({ page }) => {
      await page.goto("admin/?tab=dashboard");
      const city = page.getByRole("combobox", { name: "City", exact: true });
      await city.selectOption("jaipur");
      await page.getByRole("tab", { name: "Tomorrow", exact: true }).click();
      await page.locator(".dash-kpi").filter({ hasText: view }).click();
      const summary = page.locator(".ev-focus");
      await expect(summary).toContainText("Jaipur");
      const filterLabel = await summary.locator("strong").innerText();
      await page.reload();
      await expect(summary.locator("strong")).toHaveText(filterLabel);
      await expect(summary).toContainText("Jaipur");
      await page.goBack();
      await expect(city).toHaveValue("jaipur");
      await expect(page.getByRole("tab", { name: "Tomorrow", exact: true })).toHaveAttribute("aria-selected", "true");
      await page.goForward();
      await expect(summary).toContainText("Jaipur");
    });
  }

  test("an upcoming event opens its own admin details", async ({ page }) => {
    await page.goto("admin/?tab=dashboard");
    const list = page.locator(".dash-occ");
    await expect(list.or(page.getByText("No live events in this time.", { exact: true }))).toBeVisible();
    test.skip(!(await list.isVisible()), "No upcoming events in the selected dates");
    const firstEvent = list.getByRole("listitem").first();
    const title = await firstEvent.locator(".t").locator("b, button, a").first().innerText();
    await firstEvent.locator("button, a").first().click();
    await expect(page.getByRole("dialog")).toContainText(title);
  });
});
