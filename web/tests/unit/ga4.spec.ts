import { test,expect } from "@playwright/test";
import { gaRoute,gaCity,gaSource,gaPrivacyAllowed,gaPageCity,gaPublicPath } from "../../src/lib/ga4";
test("analytics only uses allowlisted coarse public routes",()=>{
  for(const path of ["/admin/","/host/","/login/","/auth/","/ticket/","/saved/","/profile/","/play/","/santa/","/chat/","/constructor/"])expect(gaRoute(path)).toBeNull();
  expect(gaRoute("/events/private-slug/")).toBe("event");
  expect(gaRoute("/games/word-scramble/")).toBe("game");
  expect(gaRoute("/meetups/jaipur/friends/")).toBe("explore");
});
test("city and source do not pass arbitrary user-controlled data",()=>{
  expect(gaCity("jaipur")).toBe("jaipur");
  expect(gaCity("gandhinagar")).toBe("ahmedabad");
  expect(gaCity("ahmedabad-gandhinagar")).toBe("ahmedabad");
  expect(gaCity("coming-soon")).toBe("unknown");
  expect(gaCity("person@example.com")).toBe("unknown");
  expect(gaSource("https://www.instagram.com/a-private-page","")).toBe("instagram");
  expect(gaSource("https://www.google.com/search?q=secret","")).toBe("google");
  expect(gaSource("","secret@example.com")).toBe("direct_unknown");
  expect(gaPrivacyAllowed({doNotTrack:"1"})).toBe(false);
  expect(gaPrivacyAllowed({doNotTrack:null,globalPrivacyControl:true})).toBe(false);
});

test("city SEO landing page attribution takes priority over the browse city",()=>{
  expect(gaPageCity("/meetups/delhi/strangers/", "ahmedabad")).toBe("delhi");
  expect(gaPageCity("/meetups/ahmedabad/", "mumbai")).toBe("ahmedabad");
  expect(gaPageCity("/meetups/not-live/", "mumbai")).toBe("mumbai");
  expect(gaPageCity("/games/", "bhilwara")).toBe("bhilwara");
});

test("GA landing URLs retain only allowlisted city and topic paths",()=>{
  expect(gaPublicPath("/meetups/delhi/strangers/")).toBe("/meetups/delhi/strangers/");
  expect(gaPublicPath("/meetups/mumbai")).toBe("/meetups/mumbai/");
  expect(gaPublicPath("/meetups/jaipur/weekend/")).toBe("/meetups/jaipur/weekend/");
  expect(gaPublicPath("/meetups/bengaluru/")).toBe("/explore/");
  expect(gaPublicPath("/meetups/delhi/private-user/")).toBe("/explore/");
  expect(gaPublicPath("/meetups/delhi/strangers/?token=secret")).toBe("/explore/");
  expect(gaPublicPath("/e/booking-reference-123/")).toBe("/event/");
  expect(gaPublicPath("/saved/")).toBeNull();
  expect(gaPublicPath("/admin/")).toBeNull();
  expect(gaPublicPath("/")).toBe("/");
});
