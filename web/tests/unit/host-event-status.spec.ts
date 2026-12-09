import { expect, test } from "@playwright/test";
import { hostEventDisplayStatus } from "../../src/lib/hostEvents";
test("hidden events are excluded from live lists without changing other event statuses", () => {
  expect(hostEventDisplayStatus("active", false)).toBe("inactive");
  expect(hostEventDisplayStatus("active", true)).toBe("active");
  expect(hostEventDisplayStatus("active")).toBe("visibility_unknown");
  for (const status of ["draft", "pending", "completed", "cancelled"]) expect(hostEventDisplayStatus(status, false)).toBe(status);
});
