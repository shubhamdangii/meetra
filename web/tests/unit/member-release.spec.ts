import { test, expect } from "@playwright/test";
import { memberSource, publicGallerySources } from "../audit/member-release";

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

test("gallery viewer links only to encoded public album references",()=>{
  const {gallery,viewer}=publicGallerySources();
  expect(gallery).toContain("albumRef:row.plan_ref");
  expect(gallery).toContain("count:row.photos");
  expect(viewer).toContain("p.albumRef && <Link");
  expect(viewer).toContain('"/past/?diary="+encodeURIComponent(p.albumRef)');
  expect(viewer).not.toContain("drive_url");
});
