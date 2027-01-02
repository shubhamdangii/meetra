// City controls discovery, not eligibility. The event's normal booking cutoff remains in force.
// Legacy exports retained for callers while the seven-day rule is removed.
export const CROSS_CITY_MIN_LEAD_MS = 0;
export const CROSS_CITY_MESSAGE = "";
export const PROFILE_CITY_MESSAGE = "Set your profile city before requesting a seat.";
export function crossCityBookingError(profileCity: string | null | undefined, _eventCity: string, _startMs: number, _nowMs: number): string | null {
  return profileCity?.trim() ? null : PROFILE_CITY_MESSAGE;
}
