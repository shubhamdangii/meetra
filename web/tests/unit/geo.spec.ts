import { test, expect } from "@playwright/test";
import { areaPoint, publicAreaLabel, publicAreaMapsUrl } from "../../src/lib/geo";

test("Sargasan aliases share an approximate area without revealing a venue", () => {
  const a = areaPoint("Corner Cafe Sargasan", "ahmedabad");
  const b = areaPoint("Gandhinagar Sargasan", "ahmedabad");
  expect(a).toEqual(b);
  expect(a).toEqual({ lat: 23.19, lon: 72.62, exact: true, areaName: "Sargasan" });
});

test("unverified labels never become mapped locations", () => {
  expect(areaPoint("Unknown venue", "ahmedabad").exact).toBe(false);
  expect(areaPoint("Corner Cafe Sargasan", "jaipur").exact).toBe(false);
});

test("unmapped public areas remain searchable without inventing a map pin", () => {
  expect(areaPoint("PDPU Road, Gandhinagar", "ahmedabad").exact).toBe(false);
  expect(new URL(publicAreaMapsUrl("PDPU Road, Gandhinagar", "ahmedabad", "Ahmedabad/Gandhinagar")).searchParams.get("query")).toBe("PDPU Road, Gandhinagar");
  expect(new URL(publicAreaMapsUrl("Corner Cafe Sargasan", "ahmedabad", "Ahmedabad/Gandhinagar")).searchParams.get("query")).toBe("Sargasan, Ahmedabad/Gandhinagar");
  expect(publicAreaLabel("Raysan, Gandhinagar", "Ahmedabad/Gandhinagar")).toBe("Raysan, Gandhinagar");
  expect(publicAreaLabel("", "Jaipur")).toBe("Jaipur");
});
