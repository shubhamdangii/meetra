import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test("Minglos uses one self-hosted UI type family and two selective accent families", () => {
  const css = readFileSync("public/typography.css", "utf8");
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  for (const name of ["Geist", "Bricolage_Grotesque", "Lora"]) expect(layout).toContain(name + "({");
  expect(layout).not.toMatch(/(?:Manrope|Inter|Montserrat|Urbanist|Plus_Jakarta_Sans|Poppins|Caveat)\(\{/);
  expect(layout).toContain('variable: "--font-geist"');
  expect(layout).toContain('variable: "--font-bricolage"');
  expect(layout).toContain('variable: "--font-lora"');
  expect(layout).toContain("font-src 'self'");
  expect(layout).toContain("/site.css?v=");
  expect(css).toContain("--type-ui:var(--font-geist)");
  expect(css).toContain("--type-playful:var(--font-bricolage)");
  expect(css).toContain("--type-editorial:var(--font-lora)");
  expect(css).toContain("--font-home-heading:var(--font-geist)");
  expect(css).toContain("--font-home-body:var(--font-geist)");
  expect(css).toContain("--font-footer:var(--font-geist)");
  expect(css).toContain("--type-page-size:");
  expect(css).toContain("--type-card-size:");
  expect(css).not.toMatch(/font-family:\s*var\(--type-editorial\)[^}]*}[^}]*h1\s*\{/);
  const bundle = readFileSync("scripts/mobile-images.mjs", "utf8");
  expect(bundle.indexOf("'typography.css'")).toBeGreaterThan(bundle.indexOf("'customer-ux.css'"));
  for (const font of ["Geist","Bricolage-Grotesque","Lora"]) {
    expect(readFileSync("public/fonts/"+font+"-OFL.txt","utf8")).toContain("SIL OPEN FONT LICENSE");
  }
});
