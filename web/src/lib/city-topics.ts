/** Editorial meetup collections. These are not promises of scheduled events. */
export const CITY_SEO_TOPICS = [
  { slug: "strangers", label: "Strangers meetups", title: "Strangers meetups", description: "Meet new people through small-group conversations, café meetups and shared experiences. Find upcoming dates or suggest a future meetup.", intro: "A strangers meetup is a chance to meet people outside your usual circle without needing an existing group. Choose a shared activity, check the audience and booking details, and come ready to chat.", ideas: ["Conversation tables: small groups with optional icebreakers", "Chai and board games: a shared activity to make introductions easier", "Strangers dinner: a relaxed meal with people you haven't met"], question: "Do I need to bring someone?", answer: "No companion is required for solo-friendly events. Always check the individual event's audience and guest rules before booking.", matches: /\b(strangers?|introverts?|social meetup|speed friending|conversation club|chugli club)\b/i },
  { slug: "make-friends", label: "Make new friends", title: "Make new friends", description: "Discover ways to meet people through hobbies, board games, group dinners and friendly conversations. Explore upcoming Minglos meetups.", intro: "New in town or looking to widen your social circle? Meeting over a shared interest can be easier than starting with small talk. Return to an activity you enjoy to build familiarity over time.", ideas: ["Speed friending: short, friendly conversations in rotating groups", "Board games and chai: play together rather than worry about introductions", "Hobby circles: find people who enjoy the same sport, craft or music"], question: "Is this a dating meetup?", answer: "Friendship meetups are not dating events. Check the specific event description to choose an experience that suits your intentions.", matches: /\b(friending|friends|friendship|introverts?|board games?|strangers?|chugli club|conversation club)\b/i },
  { slug: "blind-date", label: "Blind dates & singles", title: "Blind dates & singles meetups", description: "Explore ideas for singles meetups, blind dates and speed dating. Find explicitly announced dating events or suggest a new format.", intro: "A blind date is an introduction to someone you haven't met before. A group singles mixer or a speed-dating format can offer a different way to meet people. Friendship events are separate; dating is never assumed at a normal Minglos meetup.", ideas: ["Guided speed dating: short conversations with clear opt-in", "Blind coffee dates: a public café setting and mutual consent", "Singles mixer: group icebreakers with no pressure to exchange details"], question: "Are these dating events available to book?", answer: "Only explicitly listed, scheduled dating events below are available to consider for booking. The format ideas are suggestions, not confirmed events or guaranteed matches.", matches: /\b(blind dates?|speed dating|dating meetup|singles? (meetup|mixer|night)|singles? speed dating)\b/i },
  { slug: "couples", label: "Couples activities", title: "Couples activities & date night ideas", description: "Find ideas for couples, creative date nights and shared experiences. Check explicitly listed couples-friendly meetups before booking.", intro: "Looking for a change from the usual dinner date? Pick an activity that gives you something to do together, and check whether it offers two-person bookings or lets each partner reserve separately.", ideas: ["Art date night: make something together at a studio", "Couples game night: friendly challenges and shared puzzles", "Coffee and conversations: a relaxed activity for two"], question: "Can we book together?", answer: "Booking and guest rules differ by event. Check the individual listing; a regular solo meetup does not automatically allow a plus-one.", matches: /\b(couples?|date night|art date|duo date)\b/i },
  { slug: "solo", label: "Come alone & solo activities", title: "Solo activities & come-alone meetups", description: "Find solo-friendly meetup ideas, from introvert dinners to conversation tables. See upcoming dates and prepare for your first meetup.", intro: "You don't need a group chat to make a plan. A small hosted experience can give you a starting point to meet people at your own pace. Choose an activity that sounds comfortable and check the event details before joining.", ideas: ["Introvert dinner: take turns sharing conversation prompts", "Come-alone coffee meetup: an easy first step into a new social circle", "Quiet hobby session: focus on an activity and meet people naturally"], question: "What if I feel awkward arriving alone?", answer: "Pick an activity with a clear format, read the meetup guide and allow a little time to settle in. You never need to share personal details you would rather keep private.", matches: /\b(solo|come alone|introverts?|strangers?|speed friending)\b/i },
] as const;

/** Only the live-city catalogue calls this; disabled cities never get exported. */
export function citySeoTopics(citySlug: string) {
  return /^[a-z0-9][a-z0-9-]*$/.test(citySlug) ? CITY_SEO_TOPICS : [];
}

type TopicSlug = typeof CITY_SEO_TOPICS[number]["slug"];
/** Editorial suggestions, not venue partnerships or dates. Each market has different practical formats. */
const localIdeas: Record<string, Record<TopicSlug, string>> = {
  ahmedabad: {
    strangers: "A small chai conversation table in Ahmedabad or Gandhinagar; pick a neighbourhood accessible to both cities.",
    "make-friends": "A rotating board-game group around Gandhinagar or Ahmedabad that lets newcomers join without a team.",
    "blind-date": "An opt-in coffee mixer in a public café with short, guided conversations and separate sign-ups for dating.",
    couples: "A joint craft or board-game challenge for two; make the two-person booking rules clear.",
    solo: "A low-pressure introvert dinner or chai conversation circle with a clear start and end time.",
  },
  delhi: {
    strangers: "A conversation table near a convenient Metro stop; keep the group small and leave time for introductions.",
    "make-friends": "A Sunday book exchange or heritage-walk group where returning participants can build friendships over shared interests.",
    "blind-date": "A daytime singles café mixer in a well-connected public location, with opt-in introductions and no pressure to exchange numbers.",
    couples: "A paired creative workshop or a shared food-and-culture activity, with a clear total cost for both people.",
    solo: "A short museum or bookshop outing with a group discussion afterwards; choose a public meeting area with straightforward transport.",
  },
  jaipur: {
    strangers: "A small chai discussion or heritage sketching group in a public neighbourhood, with simple conversation prompts.",
    "make-friends": "A recurring art, book or photography circle where friendship can grow over several meetups.",
    "blind-date": "A guided singles coffee mixer with short conversations, explicit consent and clear expectations before the event.",
    couples: "A paired craft or miniature-painting session, or a creative walk with an activity to complete together.",
    solo: "A beginner-friendly heritage sketch walk or quiz group where it is easy to arrive without a companion.",
  },
  bhilwara: {
    strangers: "An acoustic conversation evening or chai table for people who want to meet beyond their existing circle.",
    "make-friends": "A small recurring music-jam or board-game group with a friendly welcome for first-time guests.",
    "blind-date": "A small, explicitly opt-in singles mixer at a public café, with a host guiding introductions.",
    couples: "A shared painting session or an acoustic evening with clearly explained pair-booking rules.",
    solo: "A relaxed jamming session or conversation circle with an activity to make arriving alone less awkward.",
  },
  mumbai: {
    strangers: "An after-work conversation table near a convenient railway or Metro station to reduce travel friction.",
    "make-friends": "A recurring weekend hobby group, such as a book swap or board-game table, with space for new arrivals.",
    "blind-date": "An opt-in singles mixer in a well-connected public café with timed conversations and voluntary follow-up.",
    couples: "A joint creative workshop or a short food-and-culture activity for two; plan around travel time.",
    solo: "A small weekend sketching session or conversation table with a clearly stated meeting area and duration.",
  },
};
export function localTopicIdea(citySlug: string, topicSlug: TopicSlug) {
  return localIdeas[citySlug]?.[topicSlug];
}
