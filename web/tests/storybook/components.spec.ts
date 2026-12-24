import { expect, test } from "@playwright/test";

test("button variants fit and disabled state is accessible", async ({ page }) => {
  await page.goto("/iframe.html?id=minglos-design-system-buttons--variants&viewMode=story");
  await expect(page.getByRole("button", { name: "Request a seat" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unavailable" })).toBeDisabled();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("real FAQ expands by keyboard and closes", async ({ page }) => {
  await page.goto("/iframe.html?id=minglos-first-meetup-faq--default&viewMode=story");
  const question = page.getByText("What should I say when I arrive?");
  await expect(question).toBeVisible();
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("details").first()).toHaveAttribute("open", "");
  await page.keyboard.press("Enter");
  await expect(page.locator("details").first()).not.toHaveAttribute("open", "");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
