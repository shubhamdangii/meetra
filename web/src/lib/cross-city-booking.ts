// Booking uses the registered profile city, never the city selected for browsing.
export const CROSS_CITY_MIN_LEAD_MS = 7 * 24 * 60 * 60 * 1000;
export const CROSS_CITY_MESSAGE = "You can only register for events in another city at least 7 days before they start.";
export const PROFILE_CITY_MESSAGE = "Set your profile city before requesting a seat.";
export function crossCityBookingError(profileCity: string | null | undefined, eventCity: string, startMs: number, nowMs: number): string | null {
  if (!profileCity?.trim()) return PROFILE_CITY_MESSAGE;
  if (profileCity === eventCity) return null;
  return Number.isFinite(startMs) && startMs - nowMs >= CROSS_CITY_MIN_LEAD_MS ? null : CROSS_CITY_MESSAGE;
}
