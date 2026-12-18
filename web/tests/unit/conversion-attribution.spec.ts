import { test,expect } from "@playwright/test";
import { conversionSource,conversionCity,retryAttributionWrite,firstKnownCity } from "../../src/lib/conversion-attribution";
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

test("idempotent attribution retries once and honours opt-out",async()=>{
  let calls=0;
  expect(await retryAttributionWrite(async()=>({error:++calls===1 ? "transient" : null}),()=>true)).toBe(true);
  expect(calls).toBe(2);
  calls=0;
  expect(await retryAttributionWrite(async()=>({error:++calls}),()=>false)).toBe(false);
  expect(calls).toBe(0);
  expect(await retryAttributionWrite(async()=>({error:++calls}),()=>true)).toBe(false);
  expect(calls).toBe(2);
});

test("city attribution keeps the explicit selection and one Ahmedabad/Gandhinagar bucket",()=>{
  expect(firstKnownCity("unknown","jaipur")).toBe("jaipur");
  expect(firstKnownCity("gandhinagar","mumbai")).toBe("ahmedabad");
  expect(firstKnownCity("ahmedabad-gandhinagar")).toBe("ahmedabad");
  expect(firstKnownCity(null,"person@example.com",undefined)).toBe("unknown");
  expect(firstKnownCity("delhi","jaipur")).toBe("delhi");
});
