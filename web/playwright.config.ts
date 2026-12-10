import { defineConfig, devices } from "@playwright/test";

// Browser: the Playwright build if installed, else the machine's Chrome/Edge (PW_CHANNEL=chrome|msedge to force one).
const channel = process.env.PW_CHANNEL ?? "chrome";

// Mutating UI tests must never default to production.
const baseURL = process.env.BASE_URL ?? process.env.STAGING_SITE_URL;
if (!baseURL || ["minglos.in","www.minglos.in"].includes(new URL(baseURL).hostname))
  throw new Error("E2E requires a staging or local BASE_URL.");
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 1,
  reporter: [["list"]],
  use: { channel, baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
