import { getPublicMeetupCities } from "@/lib/event-seo.server";
import { pageMeta } from "@/lib/seo";
import CityDirectory from "@/components/pages/CityDirectory";

export const metadata = pageMeta({
  title: "Meetups by city",
  description: "Explore Minglos social meetups, local experiences and upcoming dates in your city.",
  path: "/meetups/",
});

export default async function Page() {
  const cities = await getPublicMeetupCities();
  return <CityDirectory initialCities={cities.map(({ slug, name }) => ({ slug, name }))} />;
}
