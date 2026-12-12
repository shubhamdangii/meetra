// One reusable idea per type, with stable city-specific voting references.
// Scheduled events are deliberately not an input: Explore and bookings own those.
import { DISCOVER_TYPES, TEMPLATE_TYPE, cityName, ideaRef, imgSrc, typeImages } from "./events";
import { TEMPLATES } from "./data";
import { TYPE_CONTENT } from "./type-content";
import { localTemplateCover, templateIsAvailable } from "./template-cities";
import { GIFT_SPORTS_TEMPLATES } from "./gift-sports";

export function discoverPlans(city: string) {
  if (!city || city === "all") return [];
  return DISCOVER_TYPES.filter(type => templateIsAvailable(type, city)).sort((a,b) => a.localeCompare(b)).map(type => {
    const sport = GIFT_SPORTS_TEMPLATES.find(s => s.eventType === type);
    const template = TEMPLATES.find((t: { key: string }) => TEMPLATE_TYPE[t.key] === type);
    const generic = TYPE_CONTENT[type];
    const localTitle = type === "Sunrise Trek" ? "Sunrise Trek to Nahargarh"
      : type === "Street Food Walk" ? "Manek Chowk Street Food Walk" : undefined;
    const description = (sport?.blurb ?? template?.blurb ?? generic?.blurb ?? "")
      .replace(/Paddles provided\.|One drink included\.|All materials included\.|Tastings included\.|Lunch included\./gi, "")
      .replace(/with court and shuttles sorted/gi, "with court and shuttle arrangements to be confirmed").trim();
    const tags = sport?.tags.split(",").map(t => t.trim()) ?? template?.tags ?? generic?.tags.split(",").map(t => t.trim()) ?? [];
    return {
      id: ideaRef(type, city), type, title: localTitle ?? sport?.title ?? type,
      image: imgSrc(sport?.image ?? localTemplateCover(type, city)) ?? typeImages(type)[0] ?? null,
      category: sport?.category ?? template?.cat ?? "other",
      description: description || `Bring people together for ${type.toLowerCase()}. Swipe right if you want this plan in your city.`,
      steps: sport ? [...sport.steps] : template?.steps ?? generic?.steps ?? [],
      price: "Fee to be confirmed", place: "Venue to be confirmed", city: cityName(city),
      time: "Date to be announced", tags: [...new Set<string>(["Event idea", "Come solo", ...tags])],
    };
  });
}
