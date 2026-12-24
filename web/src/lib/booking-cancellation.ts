export const BOLLYTECH_REF = process.env.NEXT_PUBLIC_APP_ENV === "staging" ? "x1221-bhilwara-20261226" : "x1139-bhilwara-20261226";

/** Keep cancellation consequences consistent across the booking entry points. */
export function cancellationNotice(booking: { status: string; is_complimentary?: boolean; paid_at?: string | null }, priceType?: string, planRef?: string) {
  const seat = booking.status === "approved" ? " Your seat will be released and the door pass invalidated." : " You can request again later if seats are left.";
  if (booking.is_complimentary) return seat + " No payment was collected and no refund is due. A complimentary invitation can only be used once.";
  if (planRef === BOLLYTECH_REF) return seat + " If your payment was received, we aim to return the full eligible amount within 24 hours of cancellation. Bank processing times may vary. If you join again, you will need to pay for the new booking separately.";
  if (!booking.paid_at) return seat + " No payment has been recorded.";
  if (booking.status === "pending" || booking.status === "waitlisted") return seat + " Cancelling before confirmation starts an automatic refund. Check Your Plans for updates.";
  return seat + (priceType === "reservation" ? " Confirmed reservations are non-refundable." : " Cancelling a confirmed booking does not start an automatic refund.");
}
