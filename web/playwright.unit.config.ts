import { defineConfig } from "@playwright/test";
// Plain function tests (no browser, no site): npm run test:unit
export default defineConfig({ testDir: "tests/unit", reporter: [["list"]] });
