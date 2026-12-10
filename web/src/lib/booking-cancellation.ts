/** Keep cancellation consequences consistent across the booking entry points. */
export function cancellationNotice(booking: { status: string; paid_at?: string | null }, priceType?: string) {
  const seat = booking.status === "approved" ? " Your seat will be released and the door pass invalidated." : " You can request again later if seats are left.";
  if (!booking.paid_at) return seat + " No payment has been recorded.";
  if (booking.status === "pending" || booking.status === "waitlisted") return seat + " Cancelling before confirmation starts an automatic refund. Check Your Plans for updates.";
  return seat + (priceType === "reservation" ? " Confirmed reservations are non-refundable." : " Cancelling a confirmed booking does not start an automatic refund.");
}
