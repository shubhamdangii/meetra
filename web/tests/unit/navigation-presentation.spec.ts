import { test, expect } from "@playwright/test";
import { memberInitial, headingRevealState } from "../../src/lib/navigation-presentation";
test("unknown account has no fabricated initial",()=>{
  expect(memberInitial(undefined)).toBe("");
  expect(memberInitial(null)).toBe("");
  expect(memberInitial("   ")).toBe("");
  expect(memberInitial(" Shubham ")).toBe("S");
});
test("visible and mobile headings never disappear while loading",()=>{
  expect(headingRevealState(100,800,false,false)).toBe("visible");
  expect(headingRevealState(790,800,false,false)).toBe("visible");
  expect(headingRevealState(1200,800,false,true)).toBe("visible");
  expect(headingRevealState(1200,800,false,false)).toBe("pending");
  expect(headingRevealState(700,800,true,false)).toBe("visible");
  expect(headingRevealState(790,800,true,false)).toBe("keep");
});
