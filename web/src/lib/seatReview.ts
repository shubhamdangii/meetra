export type SeatReviewAvailability = { capacity: number; available_seats: number; review_open: boolean };
export const declineReasons = [
  ["guest_request", "Guest requested cancellation"],
  ["event_requirements", "Event requirements not met"],
  ["safety", "Safety or conduct concern"],
  ["other", "Other reason"],
] as const;
export function canApproveSeat(status: string, partySize: number, availability?: SeatReviewAvailability | null) {
  return !!availability?.review_open && status !== "waitlisted" && partySize <= availability.available_seats;
}
export function seatReviewMessage(outcome: string | undefined) {
  return ({ approved: "Approved ✓", declined: "Declined ✓", kept: "Kept on the waiting list. Queue position and notifications are unchanged.",
    waitlisted: "Request remains on the waiting list. The queue will move when seats become available.",
    closed: "Booking review is closed.", stale: "Request changed. Review the refreshed list." } as Record<string,string>)[outcome ?? ""] ?? "Could not confirm the change. Refresh before retrying.";
}
