import { test, expect } from "@playwright/test";
import { memberSource } from "../audit/member-release";

test("production highlights keep city scope and public album covers",()=>{
  const source=memberSource("PastExperiences");
  expect(source).toContain("useHostedMemories(city, true)");
  expect(source).toContain("pastCityScope(cities, pickedCity)");
  expect(source).toContain("src:row.cover");
  expect(source).not.toContain("drive_url");
});
test("notification filtering retains device settings and validated links",()=>{
  const source=memberSource("Notifications");
  expect(source).toContain("<DeviceNotificationSetting />");
  expect(source).toContain("safeReturnPath(");
  expect(source).toContain("notePeriod(x.created_at,today)");
});
