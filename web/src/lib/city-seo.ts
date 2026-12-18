/** India-local calendar dates, independent of the build runner's timezone. */
const INDIA_OFFSET = 330 * 60_000;
export function upcomingWeekendWindow(now: number) {
  const local = new Date(now + INDIA_OFFSET);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - INDIA_OFFSET;
  const day = local.getUTCDay();
  const saturday = midnight + (day === 0 ? -1 : 6 - day) * 86400_000;
  return { from: saturday, to: saturday + 2 * 86400_000 };
}

export const CITY_CATEGORY_LABELS: Record<string, string> = {
  food: "Food & café meetups", games: "Board games & social games", sports: "Sports & fitness meetups",
  night: "Nightlife & evening events", outing: "City outings", music: "Music & jam sessions", workshop: "Workshops & creative meetups",
  trips: "Trips & outdoor experiences", art: "Art & creative meetups", chai: "Chai meetups", fitness: "Fitness & yoga", film: "Film meetups", dance: "Dance meetups", comedy: "Comedy events", books: "Book meetups", tech: "Tech meetups", networking: "Networking events", bhakti: "Bhajan & Bhakti meetups", volunteer: "Volunteering", other: "Social meetups",
};

export type CityListingEvent = { start: string; end: string; category: string };
export function cityWeekendGroup<T extends CityListingEvent>(events: readonly T[], now = Date.now()) {
  const weekend = upcomingWeekendWindow(now);
  return {slug: "weekend", label: "This weekend", events: events.filter(event => Date.parse(event.end) > now && Date.parse(event.start) >= weekend.from && Date.parse(event.start) < weekend.to)};
}

export function cityBrowseGroups<T extends CityListingEvent>(events: readonly T[], now = Date.now()) {
  const active = events.filter(event => Date.parse(event.end) > now);
  const weekend = cityWeekendGroup(events, now);
  return [
    ...(weekend.events.length ? [weekend] : []),
    ...Object.entries(CITY_CATEGORY_LABELS).flatMap(([slug, label]) => {
      const matches = active.filter(event => event.category === slug);
      return matches.length >= 2 ? [{ slug, label, events: matches }] : [];
    }),
  ];
}

/** Keep static city pages compact while retaining a crawlable link for every eligible date. */
export type CityDate = CityListingEvent & {
  id: string; name: string; area: string; path: string; dateLabel: string;
  about: string; price: number; estimated: boolean;
};
export function groupCityDates<T extends CityDate>(events: readonly T[], now: number) {
  const groups = new Map<string, T[]>();
  for (const event of events.filter(e => Date.parse(e.end) > now && Number.isFinite(Date.parse(e.start))).sort((a,b) => Date.parse(a.start) - Date.parse(b.start))) {
    const key = JSON.stringify([event.name, event.area, event.category, event.price, event.estimated]);
    const dates = groups.get(key) ?? [];
    dates.push(event);
    groups.set(key, dates);
  }
  return [...groups.values()];
}

import { citySeoTopics, CITY_SEO_TOPICS } from "./city-topics";

/** Keep editorial topic collections available even without upcoming dates. */
export function cityPageGroups<T extends CityListingEvent & { name: string }>(events: readonly T[], citySlug: string, now = Date.now()) {
  const groups = cityBrowseGroups(events, now);
  const active = events.filter(event => Date.parse(event.end) > now);
  const dating = CITY_SEO_TOPICS.find(topic => topic.slug === "blind-date")!.matches;
  const couples = CITY_SEO_TOPICS.find(topic => topic.slug === "couples")!.matches;
  return [...groups, ...citySeoTopics(citySlug).map(topic => ({ slug: topic.slug, label: topic.label, events: active.filter(event => topic.matches.test(event.name) && ((topic.slug === "blind-date" || topic.slug === "couples") || (!dating.test(event.name) && !couples.test(event.name)))) }))];
}

/** Only real, non-ended listings; label with the actual calendar date on static pages. */
export function cityDayGroups<T extends CityListingEvent>(events: readonly T[], now = Date.now()) {
  const day = 86400_000;
  const midnight = Math.floor((now + INDIA_OFFSET) / day) * day - INDIA_OFFSET;
  return [0, 1].map(offset => {
    const from = midnight + offset * day;
    return {
      label: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(from),
      events: events.filter(e => Date.parse(e.end) > now && Date.parse(e.start) >= from && Date.parse(e.start) < from + day),
    };
  });
}
export const CITY_NEIGHBOURHOOD_GUIDE: Record<string, string> = {
  ahmedabad: "Compare Ahmedabad areas such as Navrangpura and SG Highway with Gandhinagar’s sectors or GIFT City when planning your journey. Check which side of the city the event actually takes place on.",
  bhilwara: "Consider your travel from areas such as RC Vyas Colony, Shastri Nagar or the city centre. Look for a published music session, hobby gathering or conversation meetup and confirm its actual address before leaving.",
  delhi: "Compare travel from central, south and west Delhi, and check whether an event is actually in Delhi, Gurugram or Noida. Allow time for the metro or other transport rather than assuming every NCR event is nearby.",
  jaipur: "Compare travel from C-Scheme, Malviya Nagar, Vaishali Nagar or your own neighbourhood before picking a cafe, hobby or social activity.",
  mumbai: "Check the listed area and travel time from places such as Bandra, Andheri, Dadar or South Mumbai. A meetup in another suburb may be a much longer journey than its distance suggests.",
};
