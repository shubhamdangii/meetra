import { test,expect } from "@playwright/test";
import { conversionSource,conversionCity } from "../../src/lib/conversion-attribution";
test("attribution only classifies allowlisted sources",()=>{
  expect(conversionSource("https://gemini.google.com/app")).toBe("gemini");
  expect(conversionSource("https://chatgpt.com/?q=private")).toBe("chatgpt");
  expect(conversionSource("https://chatgpt.com.example.org/")).toBe("referral");
  expect(conversionSource("","district")).toBe("district");
  expect(conversionSource("","bookmyshow")).toBe("bookmyshow");
  expect(conversionSource("","constructor")).toBe("direct_unknown");
  expect(conversionSource("https://minglos.in/")).toBe("direct_unknown");
  expect(conversionSource("https://www.google.co.in/")).toBe("google");
  expect(conversionCity("/meetups/ahmedabad/solo/")).toBe("ahmedabad");
  expect(conversionCity("/e/private-event/")).toBe("unknown");
});
