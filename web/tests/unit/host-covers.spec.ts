import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { HOST_COVERS, hostCoverUrl, resolveHostCover } from "../../src/lib/host-covers";

test("ten distinct bundled cover choices use valid images in landscape display slots", async () => {
  expect(HOST_COVERS.map(c => c.id)).toEqual([1,2,3,4,5,6,7,8,9,10]);
  expect(new Set(HOST_COVERS.map(c => c.photo)).size).toBe(10);
  const urls = HOST_COVERS.map(c => hostCoverUrl(c.id));
  expect(new Set(urls).size).toBe(10);
  for (const url of urls) {
    // Verify the actual rendered bundled cover, including the current template-cover assets.
    expect(url).toMatch(/\/images\/(?:template-covers|events)\/[^?#]+\.webp$/);
    const asset = url!.slice(url!.indexOf("/images/"));
    const path = "public" + decodeURIComponent(asset);
    expect(existsSync(path)).toBe(true);
    const image = await sharp(path).metadata();
    expect(image.width).toBeGreaterThanOrEqual(600);
    expect(image.height).toBeGreaterThanOrEqual(600);
  }
  // The existing illustrated catalogue uses portrait sources, displayed in landscape slots.
  // Test the actual display contract rather than the dimensions of unused legacy photos.
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(css).toMatch(/\.hp2-cover\{[^}]*aspect-ratio:3\/1/);
  expect(css).toMatch(/\.hp-cover-image\{[^}]*object-fit:cover/);
  expect(css).toMatch(/\.hpe-cover-option img\{[^}]*aspect-ratio:16\/9[^}]*object-fit:contain/);
});
test("preset overrides gallery, reset preserves gallery, new host has default", () => {
  expect(resolveHostCover(10, ["existing.jpg"])).toBe(hostCoverUrl(10));
  expect(resolveHostCover(null, ["existing.jpg"])).toBe("existing.jpg");
  expect(resolveHostCover(undefined, [])).toBe(hostCoverUrl(1));
  expect(resolveHostCover(99, ["existing.jpg"])).toBe("existing.jpg");
});
