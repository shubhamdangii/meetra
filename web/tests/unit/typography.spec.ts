import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test("hybrid typography is loaded after legacy styles and preserves the original brand", () => {
  const css = readFileSync("public/typography.css", "utf8");
  expect(css).toContain('--brand: var(--font-brand), "Plus Jakarta Sans"');
  expect(css).toContain('--display: var(--font-display), "Manrope"');
  expect(css).toContain('--body: var(--font-body), "Inter"');
  expect(css).toContain(".swap-hero{--display:var(--brand);--body:var(--brand);--serif:var(--brand);font-family:var(--brand)}");
  expect(css).toContain(".logo,.brand-wordmark,.wordmark{font-family:var(--brand)}");
  expect(readFileSync("public/styles.css", "utf8")).toContain('--hand:var(--font-hand),"Caveat"');
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  expect(layout).toContain("Manrope({");
  expect(layout).toContain("Inter({");
  expect(layout).toContain("${brand.variable} ${display.variable} ${body.variable} ${hand.variable}");
  expect(layout).toContain("/site.css?v=");
  const bundle = readFileSync("scripts/mobile-images.mjs", "utf8");
  expect(bundle.indexOf("'customer-ux.css'")).toBeGreaterThanOrEqual(0);
  expect(bundle.indexOf("'typography.css'")).toBeGreaterThan(bundle.indexOf("'customer-ux.css'"));
});
