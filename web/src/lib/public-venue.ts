/** Public, explicitly opted-in venue fields. Never use guest-only event_locations data here. */
export type PublicVenue = {
  venue_name: string;
  street_address: string;
  locality: string;
  region: string;
  postal_code: string;
};
