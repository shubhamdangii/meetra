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

/** Practical, local editorial guidance; no venue, host, or date is implied. */
const localPlanning: Record<string, Record<TopicSlug, readonly [string, string, string]>> = {
  "ahmedabad": {
    "strangers": [
      "Choose a chai or social mixer around Ahmedabad or Gandhinagar based on your starting point. If you are travelling between the two cities, leave time for the return trip; a short table-based activity can make a first visit easier.",
      "Will I need to know Gujarati?",
      "Check the language or ask about it before requesting a seat. Do not assume every group uses the same language."
    ],
    "make-friends": [
      "Try a board-game or speed-friending format after classes or work. If you live near Gandhinagar and work in Ahmedabad, look for a neighbourhood you can realistically return to for a regular hobby meetup.",
      "How do I find people to play board games with in Gandhinagar?",
      "Look for a games listing or suggest one in Discover. A recurring table is more useful for building friendships than a one-off introduction."
    ],
    "blind-date": [
      "Plan a short coffee conversation rather than a long journey between Ahmedabad and Gandhinagar. Choose an explicitly labelled singles event, and confirm the meeting place and expected format before travelling.",
      "Is speed dating the same as speed friending?",
      "No. Speed friending is about platonic connections; dating events are explicitly described as such."
    ],
    "couples": [
      "A paint-and-sip-style craft session, shared café activity or two-person game challenge can make a weekend date feel different. Check whether refreshments, materials and both places are included before paying.",
      "How do I plan a date night on a budget?",
      "Compare the total cost for two, including materials, refreshments and travel, rather than the price of a single booking."
    ],
    "solo": [
      "If you are new to the Ahmedabad–Gandhinagar area, start with a short daylight hobby session or small chai table near your usual route. Once you know the format, try a longer weekend activity.",
      "Can I request a seat even if I have never attended before?",
      "Yes, for events that accept individual guests. Check the audience rules and wait for confirmation before arriving."
    ]
  },
  "delhi": {
    "strangers": [
      "For a Delhi social mixer, check which part of the city the listing refers to, rather than assuming Delhi and every NCR neighbourhood are interchangeable. A seated table near convenient public transport is a practical first meetup.",
      "How do I choose a strangers meetup in Delhi?",
      "Compare the format, duration and location, and check the last leg of your return journey before booking."
    ],
    "make-friends": [
      "New to Delhi for work or study? Choose a recurring book swap, quiz or board-game group on a route you already use. Follow up by joining another session, without expecting personal contact details from other guests.",
      "Where can I meet new friends without going to a party?",
      "Look for daytime hobby meetups or small-group conversations; a common activity gives everyone a way to participate."
    ],
    "blind-date": [
      "Delhi dating listings can span distant parts of the city. Before accepting a singles mixer or speed date, confirm the precise public meeting instructions, the event duration and your independent journey home.",
      "Does a blind date guarantee a match?",
      "No. An opt-in social format only creates an opportunity for conversation. Any further contact is a mutual choice."
    ],
    "couples": [
      "For a Delhi date night, consider a paired pottery session, sketch outing or hands-on food activity instead of a long multi-stop itinerary. Pick a single area that gives you both enough time to arrive.",
      "Can we attend a creative workshop together?",
      "Check whether the listing is couples-friendly and whether the materials and seats are priced per person or per pair."
    ],
    "solo": [
      "A short book discussion or museum-oriented group activity is an alternative to a late-night event when you're exploring Delhi alone. Start with one convenient area and a predictable return route.",
      "What if I arrive late?",
      "Check the individual event's arrival instructions or contact support; a small group's activity may already have started."
    ]
  },
  "jaipur": {
    "strangers": [
      "A heritage sketching or chai discussion format gives Jaipur newcomers a shared subject to talk about. For an outdoor idea, check daylight and weather; for indoor ideas, confirm meeting instructions before setting out.",
      "Do I need to be good at sketching or talking to people?",
      "Choose a beginner-friendly listing where the activity is a conversation starter rather than a competition."
    ],
    "make-friends": [
      "Jaipur art, photography and book interests can be a starting point for meeting new friends. Choose a group that leaves room for beginners and repeat visits, rather than relying on a single busy weekend.",
      "Can I join a hobby circle without equipment?",
      "Read the event description for required supplies or ask the organiser before booking."
    ],
    "blind-date": [
      "A short, opt-in café mixer is a possible Jaipur singles activity. Keep it distinct from ordinary friendship meetups and plan your own transport; no private contact exchange should be expected.",
      "Can I leave a dating mixer early?",
      "Yes. You can end a conversation or leave if you are uncomfortable; you do not owe anyone a follow-up."
    ],
    "couples": [
      "A shared craft inspired by Jaipur's art traditions can be a daytime alternative to a dinner date. Consider how much time you both have, what you can make together and whether supplies cost extra.",
      "Are these craft activities currently scheduled?",
      "Only the dated listings above are offered for booking. You can vote for or suggest a new couples activity in Discover."
    ],
    "solo": [
      "For a first Jaipur outing on your own, consider a short drawing, quiz or reading session with a clear meeting point. Avoid packing several activities into the same day while you are getting used to meeting a group.",
      "Do solo activities mean I must socialise the whole time?",
      "No. Choose a format that lets you focus on the activity and participate in conversations at your own pace."
    ]
  },
  "bhilwara": {
    "strangers": [
      "A small acoustic session or chai table suits the idea of meeting beyond familiar circles in Bhilwara. Choose a shared topic, such as music or games, that makes it easy to start a conversation without bringing a group.",
      "Can I see what Minglos has hosted before?",
      "Browse the past meetup diaries for actual published photos and experiences; they are separate from upcoming dates."
    ],
    "make-friends": [
      "In Bhilwara, a repeating music jam, chess or board-game session can help people reconnect after their first introduction. Vote for an idea if no local format currently has a date.",
      "Can I suggest a meetup with an interest that isn't listed?",
      "Yes. Use Discover to suggest a format, or apply to host if you want to organise it. A suggestion is not a booking."
    ],
    "blind-date": [
      "When proposing a Bhilwara singles mixer, keep group size and event expectations clear and use a public meeting location once agreed. Never assume a regular jamming or friendship event is a dating experience.",
      "Will there be a certain gender ratio?",
      "A balanced ratio or a match is not promised. Only attend an event whose stated format you are comfortable with."
    ],
    "couples": [
      "For a Bhilwara weekend date, a paired painting activity or acoustic evening is an alternative to a meal out. If the activity involves materials or refreshments, confirm the combined cost for both guests.",
      "Can I bring my partner to a regular solo event?",
      "Only if the event explicitly allows guests or two individual bookings. Check the listing first."
    ],
    "solo": [
      "A music-oriented group or small conversation table can be a gentle way to try a new Bhilwara activity alone. If no dates are listed, use Discover to express interest rather than travel to an unconfirmed meetup.",
      "What if there are no upcoming solo meetups?",
      "Vote for a format in Discover and return to the city page when a new date is published."
    ]
  },
  "mumbai": {
    "strangers": [
      "Travel time matters for a Mumbai social mixer. Choose a table or group near a convenient rail or Metro connection, and check the actual meeting area rather than treating the whole city as one neighbourhood.",
      "Is an after-work meetup a good first choice?",
      "It can be if the timing and return route suit you. Check the event duration and give yourself time to reach the venue."
    ],
    "make-friends": [
      "A Mumbai newcomer can meet people through a weekend board-game, book or hobby group without crossing the city every week. Pick a recurring activity close enough that you can show up again.",
      "How can I make friends outside my workplace?",
      "Try a recurring activity unrelated to work, with an open group format and shared interests. Follow up only with mutual consent."
    ],
    "blind-date": [
      "Choose a Mumbai dating event around a public, well-connected meeting area that works for your schedule. Short speed-dating conversations or an opt-in singles mixer need clear expectations and time to return home.",
      "Do I have to exchange phone numbers after a speed date?",
      "No. Further contact is voluntary and mutual; a booking only covers the announced format."
    ],
    "couples": [
      "A short date activity in one Mumbai neighbourhood, such as a paired art workshop or game challenge, can leave more time for the experience and less for travel. Check total costs and whether times fit both routes.",
      "Are two tickets required for a couples activity?",
      "It depends on the event's booking setup. Confirm whether one purchase covers two places before checking out."
    ],
    "solo": [
      "If you live or work in Mumbai, start with a brief daytime social activity on a familiar route. A shared game or craft can reduce the pressure of walking into a room of strangers alone.",
      "Can I join even if I only have a couple of hours?",
      "Look for a clearly stated duration that fits your schedule, including your travel time."
    ]
  }
};
export function localTopicPlanning(citySlug: string, topicSlug: TopicSlug) {
  return localPlanning[citySlug]?.[topicSlug];
}
