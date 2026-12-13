/** Only publish facts observed in the public booking catalogue; never infer a performer or availability. */
export function eventOfferAvailability(seats: number, approvedSeats: number | null, bookingOpen: boolean) {
  if (!bookingOpen || !Number.isFinite(seats) || seats <= 0 || approvedSeats === null || !Number.isFinite(approvedSeats) || approvedSeats < 0) return undefined;
  return approvedSeats >= seats ? "https://schema.org/SoldOut" : "https://schema.org/InStock";
}
export function eventOfferValidFrom(approvedAt: string | null, startsAt: string) {
  if (!approvedAt) return undefined;
  const approved = Date.parse(approvedAt), start = Date.parse(startsAt);
  return Number.isFinite(approved) && Number.isFinite(start) && approved <= start ? new Date(approved).toISOString() : undefined;
}
