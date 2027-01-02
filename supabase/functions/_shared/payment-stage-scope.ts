// Razorpay staging safety: never use live credentials or non-QA payment rows.
export const QA_STAGE_URL = "https://xzpujadspyhrtassekkd.supabase.co";
export const QA_PLAN_REF = "x1368-ahmedabad-20270109";
export function canUsePaymentKey(url: string, key: string): boolean {
  return url !== QA_STAGE_URL || /^rzp_test_[A-Za-z0-9]+$/.test(key);
}
export function canUsePaymentPlan(url: string, plan: string | null | undefined): boolean {
  return url !== QA_STAGE_URL || plan === QA_PLAN_REF;
}
