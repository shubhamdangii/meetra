import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { HOST_COVERS, hostCoverUrl, resolveHostCover } from "../../src/lib/host-covers";

test("ten distinct bundled landscape cover choices with available images", async () => {
  expect(HOST_COVERS.map(c => c.id)).toEqual([1,2,3,4,5,6,7,8,9,10]);
  expect(new Set(HOST_COVERS.map(c => c.photo)).size).toBe(10);
  for (const c of HOST_COVERS) {
    const path = `public/images/events/${c.photo}/cover.webp`;
    expect(existsSync(path)).toBe(true);
    const image = await sharp(path).metadata();
    expect(image.width).toBeGreaterThan(image.height ?? 0);
    expect(hostCoverUrl(c.id)).toContain(`/images/events/${encodeURIComponent(c.photo)}/cover.webp`);
  }
});
test("preset overrides gallery, reset preserves gallery, new host has default", () => {
  expect(resolveHostCover(10, ["existing.jpg"])).toBe(hostCoverUrl(10));
  expect(resolveHostCover(null, ["existing.jpg"])).toBe("existing.jpg");
  expect(resolveHostCover(undefined, [])).toBe(hostCoverUrl(1));
  expect(resolveHostCover(99, ["existing.jpg"])).toBe("existing.jpg");
});
