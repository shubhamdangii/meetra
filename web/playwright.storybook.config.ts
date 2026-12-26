import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/storybook",
  fullyParallel: true,
  use: {
    baseURL: "http://127.0.0.1:6006",
    browserName: "chromium",
    reducedMotion: "reduce",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox"] }
      : {},
  },
  webServer: {
    command: "npm run storybook -- --ci",
    url: "http://127.0.0.1:6006",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "small-phone", use: { viewport: { width: 360, height: 800 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "tablet-landscape", use: { viewport: { width: 1024, height: 768 } } },
    { name: "laptop", use: { viewport: { width: 1440, height: 960 } } },
  ],
});
