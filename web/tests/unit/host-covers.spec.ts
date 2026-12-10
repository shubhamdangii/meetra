import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { HOST_COVERS, hostCoverUrl, resolveHostCover } from "../../src/lib/host-covers";

test("ten distinct bundled cover choices with available images", () => {
  expect(HOST_COVERS.map(c => c.id)).toEqual([1,2,3,4,5,6,7,8,9,10]);
  expect(new Set(HOST_COVERS.map(c => c.photo)).size).toBe(10);
  for (const c of HOST_COVERS) expect(existsSync(`public/images/template-covers/${c.photo}/1.webp`)).toBe(true);
});
test("preset overrides gallery, reset preserves gallery, new host has default", () => {
  expect(resolveHostCover(10, ["existing.jpg"])).toBe(hostCoverUrl(10));
  expect(resolveHostCover(null, ["existing.jpg"])).toBe("existing.jpg");
  expect(resolveHostCover(undefined, [])).toBe(hostCoverUrl(1));
  expect(resolveHostCover(99, ["existing.jpg"])).toBe("existing.jpg");
});
