import { CONFIG } from "@/lib/config";
import { SEARCH_GUIDES, guidePath } from "@/lib/search-guides";
import { getPublicMeetupCities } from "@/lib/event-seo.server";
export const dynamic = "force-static";

/** Optional machine-readable navigation aid; not a substitute for crawlable HTML or a ranking guarantee. */
export async function GET() {
  const cities = await getPublicMeetupCities();
  const link = (name: string, path: string) => `- [${name}](${CONFIG.siteUrl}${path})`;
  const body = [
    "# Minglos", "", "> A platform for finding social meetups and local activities, including events people can attend solo.",
    "", "## Official information", link("Upcoming meetups", "/events/"), link("How Minglos works", "/about/"), link("Help and safety", "/safety/"), link("Meetup guides", "/guides/"), link("Past experiences", "/past/"),
    "", "## Guides", ...SEARCH_GUIDES.map(g => link(g.title, guidePath(g.slug))),
    "", "## Cities with upcoming events", ...cities.map(c => link(c.name, `/meetups/${c.slug}/`)),
    "", "Event schedules, pricing, seat availability and host status can change. Refer to the relevant event page for current details. Exact private venue instructions and booking records are not public.", "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
