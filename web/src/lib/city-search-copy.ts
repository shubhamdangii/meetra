// Search snippets and context-specific links for existing city and guide routes.
export const TOPIC_SEARCH = {
  strangers: { title: "Strangers meetups", phrase: "small-group meetups with new people", guides: ["speed-friending", "first-solo-meetup", "find-local-events"] },
  "make-friends": { title: "Make new friends", phrase: "friendship-building activities and social meetups", guides: ["make-new-friends", "speed-friending", "board-game-meetups", "free-and-affordable-meetups", "find-local-events"] },
  "blind-date": { title: "Blind dates & singles", phrase: "blind date and singles meetup ideas", guides: ["date-night-ideas"] },
  couples: { title: "Couples & date ideas", phrase: "couples activities and date-night ideas", guides: ["date-night-ideas"] },
  solo: { title: "Solo activities & meetups", phrase: "solo-friendly activities and small-group meetups", guides: ["first-solo-meetup", "free-and-affordable-meetups", "find-local-events"] },
} as const;
type TopicKey = keyof typeof TOPIC_SEARCH;
const isTopic = (slug: string): slug is TopicKey => Object.prototype.hasOwnProperty.call(TOPIC_SEARCH, slug);
export function citySearchCopy(name: string, hasDates: boolean) {
  return {
    title: `Meetups & weekend plans in ${name}`,
    description: hasDates
      ? `Find social meetups and things to do in ${name}. Check published dates, prices and seat availability, or explore weekend ideas.`
      : `Explore social meetup and weekend ideas in ${name}. No upcoming dates are listed yet. Suggest a plan or apply to host.`,
  };
}
export function topicSearchCopy(slug: string, name: string, hasDates: boolean) {
  if (!isTopic(slug)) return null;
  const topic = TOPIC_SEARCH[slug];
  return {
    title: `${topic.title} in ${name}`,
    description: hasDates
      ? `Explore ${topic.phrase} in ${name}. Check published dates, costs and how to join.`
      : `Explore ${topic.phrase} in ${name}. No matching dates are listed yet; suggest a meetup.`,
  };
}
export function topicGuideSlugs(slug: string): readonly string[] {
  return isTopic(slug) ? TOPIC_SEARCH[slug].guides : [];
}
export function guideLocalTopics(slug: string) {
  return (Object.keys(TOPIC_SEARCH) as TopicKey[]).filter(key => topicGuideSlugs(key).includes(slug)).map(key => ({ slug: key, label: TOPIC_SEARCH[key].title }));
}
