import { expect, test } from "@playwright/test";
import { hostEventDisplayStatus, sortHostEvents } from "../../src/lib/hostEvents";
test("hidden events are excluded from live lists without changing other event statuses", () => {
  expect(hostEventDisplayStatus("active", false)).toBe("inactive");
  expect(hostEventDisplayStatus("active", true)).toBe("active");
  expect(hostEventDisplayStatus("active")).toBe("visibility_unknown");
  for (const status of ["draft", "pending", "completed", "cancelled"]) expect(hostEventDisplayStatus(status, false)).toBe(status);
});

test("upcoming host events remain on the first page even with many older events", () => {
  const past = Array.from({length: 15}, (_, id) => ({id, status:"approved", display_status:"completed", starts_at:"2026-01-01"}));
  const soon = {id: 20, status:"approved", display_status:"active", starts_at:"2026-12-14"};
  const later = {...soon, id: 21, starts_at:"2026-12-20"};
  const draft = {...soon, id: 22, status:"draft", display_status:"draft"};
  const pending = {...soon, id: 23, status:"pending", display_status:"pending"};
  const rows = [...past, later, pending, soon, draft];
  expect(sortHostEvents(rows).slice(0,4).map(e=>e.id)).toEqual([20,21,22,23]);
  expect(sortHostEvents(rows,true).slice(0,4).map(e=>e.id)).toEqual([21,20,22,23]);
  expect(rows[0].id).toBe(0);
});
