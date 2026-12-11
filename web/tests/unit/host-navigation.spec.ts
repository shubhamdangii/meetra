import { test, expect } from "@playwright/test";
import { hostIdentity, ownHostProfileHref, hostEntryAction, HOST_DASHBOARD, HOST_CREATE, HOST_EDIT } from "../../src/lib/hostNavigation";
test("active host gets their own public profile; inactive and ordinary users get no shortcut", () => {
  expect(ownHostProfileHref(hostIdentity({id:187,status:"active",email:"private@example.invalid"}))).toBe("/host-profile/?id=187");
  expect(hostIdentity({id:187,status:"active",email:"private@example.invalid"})).toEqual({id:187,status:"active"});
  expect(ownHostProfileHref(hostIdentity({id:187,status:"inactive"}))).toBeNull();
  expect(ownHostProfileHref(hostIdentity(null))).toBeNull();
  expect(ownHostProfileHref(hostIdentity({id:"not-an-id",status:"active"}))).toBe(HOST_EDIT);
});
test("dashboard, create and profile routes remain independent", () => {
  for (const [href,action] of [[HOST_DASHBOARD,"dashboard"],[HOST_CREATE,"create"],[HOST_EDIT,"profile"]]) {
    expect(hostEntryAction(new URL(href,"https://staging.example.invalid").searchParams)).toBe(action);
  }
  expect(hostEntryAction(new URLSearchParams())).toBeNull();
  expect(hostEntryAction(new URLSearchParams("new=0&profile=0"))).toBeNull();
});
