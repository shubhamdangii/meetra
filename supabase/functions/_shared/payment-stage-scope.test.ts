import { canUsePaymentKey, canUsePaymentPlan, QA_STAGE_URL, QA_PLAN_REF } from "./payment-stage-scope.ts";
Deno.test("staging accepts only Razorpay test keys", () => {
  for (const [key, allowed] of [["rzp_test_Synthetic123", true], ["rzp_live_Synthetic123", false], ["", false], ["rzp_test_", false], ["rzp_test_Synthetic-123", false]] as const)
    if (canUsePaymentKey(QA_STAGE_URL, key) !== allowed) throw new Error("staging key scope");
});
Deno.test("staging accepts only the existing QA event", () => {
  for (const [plan, allowed] of [[QA_PLAN_REF, true], ["x1370-ahmedabad-20270102", false], [null, false], ["", false]] as const)
    if (canUsePaymentPlan(QA_STAGE_URL, plan) !== allowed) throw new Error("staging plan scope");
});
Deno.test("production policy remains unchanged by staging-only scope", () => {
  if (!canUsePaymentKey("https://production.invalid", "rzp_live_Synthetic123") || !canUsePaymentPlan("https://production.invalid", "ordinary-event")) throw new Error("production policy changed");
});
