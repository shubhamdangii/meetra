// Display UI only from known account details; placeholders never impersonate a member.
export function memberInitial(name?: string | null): string {
  return name?.trim().slice(0, 1).toUpperCase() || "";
}
// Existing visible content never starts an entrance animation on route changes.
export function headingRevealState(top: number, viewportHeight: number, pending: boolean, quiet: boolean): "visible" | "pending" | "keep" {
  if (quiet || top < viewportHeight * 0.95 || (!pending && top < viewportHeight + 80)) return "visible";
  if (top >= viewportHeight + 80) return "pending";
  return "keep";
}
