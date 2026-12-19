import { citySeoTopics } from "@/lib/city-topics";
import { cityBrowseGroups } from "@/lib/city-seo";
import { CONFIG } from "@/lib/config";
import { gamePages, getPublicMemories } from "@/lib/content-seo.server";
import { gamePath } from "@/lib/public-pages";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
export const dynamic = "force-static";

/** Optional machine-readable navigation aid; not a substitute for crawlable HTML or a ranking guarantee. */
export async function GET() {
  const [cities, memories] = await Promise.all([getPublicMeetupCities(), getPublicMemories()]);
  const link = (name: string, path: string) => `- [${name}](${CONFIG.siteUrl}${path})`;
  const body = [
    "# Minglos", "", "> A platform for finding social meetups and local activities, including events people can attend solo.",
    "", "## Official information", link("Upcoming meetups", "/events/"), link("How Minglos works", "/about/"), link("Help and safety", "/safety/"), link("Meetup guides", "/guides/"), link("Past experiences", "/past/"), link("Free party games and online rooms", "/games/"), link("Host application", "/host/"),
    "", "## Public past meetup diaries (not upcoming events)", link("Gouransh Is Live — Bhilwara", "/past/goransh-live/"),
    ...memories.map(m => link((m.name + " — " + m.city).replace(/[\[\]\r\n]/g, " "), m.path)),
    "", "## Public game pages", ...gamePages.map(g => link(g.name, gamePath(g.id))),
    "", "## Guides", ...SEARCH_GUIDES.map(g => link(g.title, guidePath(g.slug))),
    "", "## Live city directories and meetup formats", ...cities.flatMap(c => [link(c.name, `/meetups/${c.slug}/`), ...citySeoTopics(c.slug).map(t => link(`${c.name}: ${t.label}`, `/meetups/${c.slug}/${t.slug}/`))]),
    "", "## Weekend and activity collections with published dates", ...cities.flatMap(c => cityBrowseGroups(c.events).map(g => link(`${c.name}: ${g.label}`, `/meetups/${c.slug}/${g.slug}/`))),
    "", "## Published upcoming event pages", ...cities.flatMap(c => c.events.map(e => link(`${e.name} — ${c.name}, ${e.dateLabel}`.replace(/[\[\]\r\n]/g, " "), e.path))),
    "", "Minglos is a social activities platform in India. Browse each city directory for published dates; a live city can have no upcoming events. Booking fees and separate expenses depend on the event.",
    "Friendship and dating are separate meetup formats. City topic pages may contain ideas rather than scheduled events. A seat request or swipe is not a confirmed booking. Minglos does not promise a match or a host or venue that has not been assigned.",
    "", "Event schedules, pricing, seat availability and host status can change. Refer to the relevant event page for current details. Exact private venue instructions and booking records are not public.", "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
