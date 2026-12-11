/** Hidden approved events retain their database status; never assume visibility if extras failed to load. */
export const hostEventDisplayStatus = (status: string, isActive?: boolean) =>
  status !== "active" ? status : isActive === false ? "inactive" : isActive === true ? "active" : "visibility_unknown";

/** Prioritize actionable events before the first page is sliced; keep past events accessible. */
export function sortHostEvents<T extends { status: string; display_status: string; starts_at: string }>(events: readonly T[], recent = false): T[] {
  const rank = (e: T) => e.display_status === "active" ? 0 : e.status === "draft" ? 1 : e.status === "pending" ? 2 : e.display_status === "visibility_unknown" ? 3 : 4;
  return [...events].sort((a,b) => rank(a) - rank(b) || (recent ? b.starts_at.localeCompare(a.starts_at) : a.starts_at.localeCompare(b.starts_at)));
}
