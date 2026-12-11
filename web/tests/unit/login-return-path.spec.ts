import { expect, test } from "@playwright/test";
import { loginReturnPath, safeReturnPath } from "../../src/lib/profile-validation";

test("login preserves profile section and query on production and staging", () => {
  expect(loginReturnPath(new URL("https://minglos.in/profile/#my-tribe"))).toBe("/profile/#my-tribe");
  expect(loginReturnPath(new URL("https://example.org/meetra/profile/?source=home#my-tribe"), "/meetra")).toBe("/profile/?source=home#my-tribe");
  expect(loginReturnPath(new URL("https://example.org/meetra/"), "/meetra")).toBe("/");
  expect(loginReturnPath(new URL("https://example.org/meetra-other/profile/#my-tribe"), "/meetra")).toBe("/meetra-other/profile/#my-tribe");
  expect(safeReturnPath("/profile/#my-tribe")).toBe("/profile/#my-tribe");
});
test("return paths still reject redirects to unsafe destinations", () => {
  for (const path of ["//evil.example", "/%2f/evil.example", "/%5cevil.example", "/login/"]) {
    expect(loginReturnPath({pathname:path,search:"",hash:"#my-tribe"}, "", "/profile/")).toBe("/profile/");
  }
});
