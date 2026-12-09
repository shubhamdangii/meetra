/** Operational queue only: does not change bookings, publication or host assignments. */
type HostReadinessEvent = {
  host_id: number | null;
  status: string;
  display_status: string;
  starts_at: string;
  ends_at: string;
  is_active?: boolean;
};

export function hostAssignmentQueue<T extends HostReadinessEvent>(events: readonly T[], now: number) {
  const all = events.filter(e => e.status === "approved" && e.display_status === "active" &&
    e.host_id == null && e.is_active !== false && Date.parse(e.ends_at) > now &&
    Number.isFinite(Date.parse(e.starts_at)))
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return { all, urgent: all.filter(e => Date.parse(e.starts_at) <= now + 24 * 3600000) };
}
