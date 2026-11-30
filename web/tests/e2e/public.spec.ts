import { expect, test, type Page } from "@playwright/test";
import { tenv } from "../qa/fixtures";

// Logged-out visitor checks on the live site. Logged-in roles are covered by tests/db (rules) and manual checks.
const istYmd = (offsetDays: number) => new Date(Date.now() + 5.5 * 36e5 + offsetDays * 864e5).toISOString().slice(0, 10).replace(/-/g, "");
// The 4 tests marked "QA site" need real events, which only exist on the QA copy of the site (the local build, with the QA_ events seeded on the live project).
// Run them with:  BASE_URL=http://localhost:3100/meetra/ npx playwright test   (the /qa command does this).
const QA_SITE = /localhost:3100/.test(process.env.BASE_URL ?? "");
const qaEnv = (k: "TEST_SUPABASE_URL" | "TEST_SUPABASE_ANON_KEY") => tenv()[k];
async function qaPlanRef(title: string) {
  const r = await fetch(`${qaEnv("TEST_SUPABASE_URL")}/rest/v1/custom_plans?select=plan_ref&deleted_at=is.null&order=starts_at.asc&title=eq.${encodeURIComponent(title)}`, { headers: { apikey: qaEnv("TEST_SUPABASE_ANON_KEY") } });
  const j = (await r.json()) as { plan_ref: string }[]; if (!j[0]) throw new Error("QA event missing: " + title);
  return j[0].plan_ref;
}
const errors = (page: Page) => {
  const list: string[] = [];
  page.on("pageerror", (e) => list.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) list.push("console: " + m.text()); });
  return list;
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
const settle = (page: Page) => page.waitForTimeout(3500);

for (const path of ["", "events/", "past/", "games/", "partners/", "swipe/", "host/", "login/", "about/"]) {
  test(`page /${path} loads without errors or sideways scroll`, async ({ page }) => {
    const errs = errors(page);
    await page.goto(path); await settle(page);
    await noSideScroll(page);
    expect(errs, errs.join("\n")).toEqual([]);
  });
}

test("point 7 · 'Real people, real nights' is a simple strip you swipe right to left; scrolling the page does not move it", async ({ page }) => {
  await page.goto(""); await settle(page);
  const r = await page.evaluate(async () => {
    const sec = document.querySelector("section.moments") as HTMLElement;
    const strip = Array.from(sec.querySelectorAll<HTMLElement>("*")).find((el) => el.scrollWidth > el.clientWidth + 20 && /auto|scroll/.test(getComputedStyle(el).overflowX))!;
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    window.scrollTo({ top: sec.getBoundingClientRect().top + scrollY - 100, behavior: "instant" as ScrollBehavior }); await frame();
    await new Promise((res) => setTimeout(res, 800));   // let the strip settle on its first photo (scroll snap)
    const before = strip.scrollLeft;
    window.scrollBy({ top: 400, behavior: "instant" as ScrollBehavior }); await frame(); await new Promise((res) => setTimeout(res, 800));
    const afterPageScroll = strip.scrollLeft;
    strip.scrollTo({ left: 300, behavior: "instant" as ScrollBehavior }); await frame();
    return { pinned: !!sec.querySelector(".pin"), before, afterPageScroll, swiped: strip.scrollLeft, vw: innerWidth, docW: document.documentElement.scrollWidth };
  });
  expect(r.pinned).toBe(false);                         // no pinned section any more
  expect(r.afterPageScroll).toBe(r.before);             // page scroll does not slide the photos
  expect(r.swiped).toBeGreaterThan(100);                // the person swipes it sideways
  expect(r.docW).toBeLessThanOrEqual(r.vw);             // no sideways page scroll
});

test("point 11 · photo strip section doesn't touch the sections around it", async ({ page }) => {
  await page.goto(""); await settle(page);
  const gap = await page.evaluate(() => {
    const s = document.querySelector("section.moments") as HTMLElement; const prev = s.previousElementSibling as HTMLElement, next = s.nextElementSibling as HTMLElement;
    const r = s.getBoundingClientRect();
    return { above: r.top - prev.getBoundingClientRect().bottom, below: next.getBoundingClientRect().top - r.bottom, border: getComputedStyle(s).borderLeftWidth, display: getComputedStyle(s).display };
  });
  expect(gap.above).toBeGreaterThanOrEqual(0); expect(gap.below).toBeGreaterThanOrEqual(0);
  expect(gap.border).toBe("0px");
});

test("points 3/12/13 · a past date shows 'ended', no request button, and offers the next date (QA site)", async ({ page }) => {
  test.skip(!QA_SITE, "needs the QA_Past event from the QA seed");
  await page.goto(`event/?id=${await qaPlanRef("QA_Past event")}`); await settle(page);
  await expect(page.locator(".status-card.s-closed")).toContainText(/ended/i);
  await expect(page.locator("#book button[type=submit]")).toHaveCount(0);
  await expect(page.locator(".status-card a", { hasText: /Next date/ })).toBeVisible();
  // the link opens a different (future) date, which takes requests
  const before = page.url();
  await page.locator(".status-card a", { hasText: /Next date/ }).click(); await settle(page);
  expect(page.url()).not.toBe(before);
  await expect(page.locator("#book button[type=submit]")).toBeVisible();
});

test("point 12 · lists mark events whose booking has closed (QA site)", async ({ page }) => {
  test.skip(!QA_SITE, "needs the QA_Booking closed event from the QA seed");
  await page.goto("events/"); await settle(page);
  const states = await page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => ({ title: c.querySelector("h3, .card-title, b")?.textContent ?? "", closed: c.classList.contains("card-closed"), badge: !!c.querySelector(".closed-badge"), text: c.querySelector(".card-stats")?.textContent ?? "" })));
  expect(states.length).toBeGreaterThan(0);
  for (const s of states) {
    expect(s.closed).toBe(s.badge);                                   // greyed <=> badge
    if (s.closed) expect(s.text).toMatch(/closed|ended/i); else expect(s.text).toMatch(/seats left|Full/);
  }
  // and the seeded cases really are marked the right way
  expect(states.filter((s) => s.closed).length, "QA_Booking closed should be shown as closed").toBeGreaterThanOrEqual(1);
  expect(states.filter((s) => !s.closed).length, "open QA events should not be shown as closed").toBeGreaterThanOrEqual(1);
});

test("point 6 · map zooms with double-tap and pinch, and pans (QA site)", async ({ page }, info) => {
  test.skip(!QA_SITE, "needs QA events with an area so the map has pins");
  await page.goto("events/?view=map"); await settle(page);
  const map = page.locator(".amap").first(); await map.scrollIntoViewIfNeeded();
  const zoom = () => map.evaluate((el) => Number((el.querySelector(".amap-tile") as HTMLImageElement)?.src.split("/").at(-3)));
  const z0 = await zoom();
  const b = (await map.boundingBox())!;
  await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(400);
  expect(await zoom()).toBe(z0 + 1);
  if (info.project.name === "phone") {
    // two-finger pinch out through the DevTools protocol
    const cdp = await page.context().newCDPSession(page);
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const pts = (d: number) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(20) });
    for (let d = 25; d <= 90; d += 5) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(d) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
    expect(await zoom()).toBeGreaterThan(z0 + 1);
  }
  const before = await map.evaluate((el) => (el.querySelector(".amap-tile") as HTMLElement).style.transform);
  await page.mouse.move(b.x + 100, b.y + 100); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y + 60, { steps: 6 }); await page.mouse.up();
  expect(await map.evaluate((el) => (el.querySelector(".amap-tile") as HTMLElement).style.transform)).not.toBe(before);
});

test("point 8 · host form start/end fields don't overlap", async ({ page }) => {
  await page.goto("host/"); await settle(page);
  const own = page.getByRole("radio", { name: /Create my own/ });
  if (await own.count()) await own.click();
  const [s, e] = await Promise.all([page.locator("#hs").boundingBox(), page.locator("#he2").boundingBox()]);
  expect(s && e).toBeTruthy();
  const overlap = !(s!.x + s!.width <= e!.x || e!.x + e!.width <= s!.x || s!.y + s!.height <= e!.y || e!.y + e!.height <= s!.y);
  expect(overlap).toBe(false);
  expect(s!.height).toBeGreaterThanOrEqual(44);
});

test("point 9 · Brands & venues reachable from the navbar 'More' menu", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "phone uses the ☰ menu (already lists Brands & venues)");
  await page.goto(""); await settle(page);
  await page.getByRole("button", { name: /More/ }).click();
  await page.getByRole("menuitem", { name: /brands & venues/i }).click();
  await expect(page).toHaveURL(/partners/);
});

test("point 9 · partner form validates empty input", async ({ page }) => {
  await page.goto("partners/"); await settle(page);
  await page.getByRole("button", { name: /Send enquiry/ }).click();
  await expect(page.locator(".form-msg.err")).toBeVisible();
});

test("point 14 · swipe deck has every open plan (same count as Explore minus closed ones) (QA site)", async ({ page }) => {
  test.skip(!QA_SITE, "needs the QA events");
  await page.goto("events/"); await settle(page);
  const total = Number((await page.locator(".ex-bar span.muted").first().textContent())?.match(/(\d+) plan/)?.[1]);
  const closed = await page.locator(".card.card-closed").count();   // only today's plans can be closed
  expect(total).toBeGreaterThanOrEqual(8);   // the QA seed has at least 8 upcoming Ahmedabad events (was 30+ sample plans)
  await page.goto("swipe/"); await settle(page);
  const deck = Number((await page.getByText(/^\d+ of \d+$/).first().textContent())?.split(" of ")[1]);
  expect(deck).toBe(total - closed);
});

test("point 15 · every game has a retro cover that loads", async ({ page }) => {
  await page.goto("games/"); await settle(page);
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
  await page.waitForTimeout(1500);
  const covers = await page.evaluate(() => [...document.querySelectorAll("img.game-cover, .party-cover img")].map((i) => ({ src: (i as HTMLImageElement).src, ok: (i as HTMLImageElement).naturalWidth > 0 })));
  expect(covers.length).toBe(23);
  expect(covers.filter((c) => !c.ok).map((c) => c.src)).toEqual([]);
});

test("deep link to an unknown plan shows a friendly message", async ({ page }) => {
  await page.goto("event/?id=QA_does-not-exist-20200101"); await settle(page);
  await expect(page.getByText(/wandered off/)).toBeVisible();
});

test("point 8 · 'Become a host' lists events for the city you chose (saved city loads after first paint)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mt-city", JSON.stringify("jaipur")));
  await page.goto("host/"); await settle(page);
  await expect(page.locator("#hcity")).toHaveValue("jaipur");
  // the list is reliable: the same answer on reload
  const count = async () => (await page.getByRole("radio", { name: /Pick an event/ }).textContent()) ?? "";
  const first = await count(); await page.reload(); await settle(page);
  expect(await count()).toBe(first);
});

test("footer Instagram link opens the minglos.in page in a new tab", async ({ page }, info) => {
  const errs = errors(page);
  await page.goto(""); await settle(page);
  const link = page.locator("footer a", { hasText: /^Instagram$/ });
  await link.scrollIntoViewIfNeeded();
  await expect(link).toHaveAttribute("href", "https://instagram.com/minglos.in");
  await expect(link).toHaveAttribute("target", "_blank");
  await page.screenshot({ path: `test-results/footer-instagram-${info.project.name}.png` });
  expect(errs, errs.join("\n")).toEqual([]);
});

test("install app files work wherever the site lives (/meetra/ or the domain root): manifest icons load, service worker registers", async ({ page, request, baseURL }) => {
  const errs = errors(page);
  await page.goto(""); await settle(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifestUrl = new URL(href!, baseURL!).href;
  const m = await (await request.get(manifestUrl)).json();
  expect(new URL(m.start_url, manifestUrl).pathname).toBe(new URL(baseURL!).pathname);
  for (const icon of m.icons) expect((await request.get(new URL(icon.src, manifestUrl).href)).status(), icon.src).toBe(200);
  const base = new URL(baseURL!).pathname.replace(/\/?$/, "/");
  const scope = await page.evaluate(async (b) => (await navigator.serviceWorker.register(b + "sw.js", { scope: b })).scope, base);
  expect(scope).toBe(baseURL!.replace(/\/?$/, "/"));
  expect(errs, errs.join("\n")).toEqual([]);
});

test("Google login: on minglos.in Google is asked directly (its screen names minglos.in); elsewhere via Supabase", async ({ page, baseURL }) => {
  const live = new URL(baseURL!).origin === "https://minglos.in";
  let target = "";
  await page.route(/accounts\.google\.com|supabase\.co\/auth\/v1\/authorize/, (r) => { target = r.request().url(); return r.abort(); });
  await page.goto("login/"); await settle(page);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect.poll(() => target, { timeout: 10_000 }).not.toBe("");
  const u = new URL(target);
  if (live) {
    expect(u.host).toBe("accounts.google.com");
    expect(u.searchParams.get("redirect_uri")).toBe("https://minglos.in/login/");
    expect(u.searchParams.get("response_type")).toBe("id_token");
    expect(u.searchParams.get("nonce")).toMatch(/^[0-9a-f]{64}$/);
  } else {
    expect(u.pathname).toContain("/auth/v1/authorize");
  }
});

test("Google login sad paths: a token with the wrong state is refused, 'cancel' shows no error, the token leaves the address bar", async ({ page }) => {
  await page.goto("login/"); await settle(page);
  await page.goto("login/#id_token=fake.token.value&state=wrong"); await page.reload(); await settle(page);
  await expect(page.getByRole("status")).toContainText("didn't finish");
  expect(page.url()).not.toContain("id_token");
  await page.goto("login/#error=access_denied"); await page.reload(); await settle(page);
  await expect(page.getByRole("status")).toHaveText("");
});
