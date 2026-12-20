const { chromium, expect } = require("@playwright/test");

const base = process.env.SLEIGH_TEST_URL ?? "http://localhost:3100/meetra-staging/";
const during = new Date("2026-12-20T12:00:00+05:30");
const expired = new Date("2026-12-27T00:00:00+05:30");

async function open(browser, route, options, time = during) {
  const context = await browser.newContext({ serviceWorkers: "block", ...options });
  const page = await context.newPage();
  await page.clock.setFixedTime(time);
  const response = await page.goto(new URL(route, base).href, { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  return { context, page, sleigh: page.locator("[data-seasonal-sleigh]") };
}

async function inView(sleigh) {
  await expect.poll(() => sleigh.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.left > 14 && rect.right < innerWidth - 12 && Number(getComputedStyle(el).opacity) > 0.9;
  }), { timeout: 10_000 }).toBe(true);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.HOST_CHROMIUM_PATH, args: ["--no-sandbox"] });
  try {
    const mobile = await open(browser, "", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await inView(mobile.sleigh);
    const rect = await mobile.sleigh.boundingBox();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    await mobile.page.evaluate(({ x, y }) => {
      const control = document.createElement("button");
      control.id = "sleigh-pass-through-test";
      Object.assign(control.style, { position: "fixed", width: "44px", height: "44px", left: (x - 22) + "px", top: (y - 22) + "px", zIndex: 44 });
      control.addEventListener("click", () => { control.dataset.clicked = "yes"; });
      document.body.append(control);
    }, { x, y });
    await mobile.page.touchscreen.tap(x, y);
    await expect(mobile.page.locator("#sleigh-pass-through-test")).toHaveAttribute("data-clicked", "yes");
    await expect(mobile.sleigh).toHaveCSS("opacity", "0", { timeout: 1_500 });
    await mobile.context.close();

    for (const route of ["events/", "swipe/", "games/", "saved/", "host/", "admin/"]) {
      const desktop = await open(browser, route, { viewport: { width: 1366, height: 768 } });
      await inView(desktop.sleigh);
      if (route === "events/") {
        const box = await desktop.sleigh.boundingBox();
        await desktop.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await expect(desktop.sleigh).toHaveCSS("opacity", "0", { timeout: 1_500 });
      }
      await desktop.context.close();
    }

    const reduced = await open(browser, "", { reducedMotion: "reduce" });
    await expect(reduced.sleigh).toBeHidden();
    await reduced.context.close();

    const after = await open(browser, "", {}, expired);
    await expect(after.sleigh).toHaveCSS("opacity", "0");
    await expect.poll(() => after.sleigh.evaluate(el => el.getAnimations().length)).toBe(0);
    await after.context.close();
    console.log("PASS stage routes, tap, hover, pointer pass-through, reduced motion and IST expiry.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
