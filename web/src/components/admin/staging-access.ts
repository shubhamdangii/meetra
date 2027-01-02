// Convenience for the two synthetic accounts in the isolated staging project only.
// Never grants a role or a verified MFA session; server-side enforcement wins.
export function canUseStagingQaAdmin(
  isStaging: boolean,
  backendUrl: string,
  email: string | undefined,
  eligible: boolean | undefined,
  enforced: boolean | undefined,
): boolean {
  return isStaging === true &&
    backendUrl === "https://xzpujadspyhrtassekkd.supabase.co" &&
    eligible === true && enforced === false &&
    (email === "qa-a@example.invalid" || email === "qa-s@example.invalid");
}
