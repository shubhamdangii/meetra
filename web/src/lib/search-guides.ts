// Public, editorial answers. No invented venue, review, seat count or city claims.
export const SEARCH_GUIDES = [
  {
    slug: "first-solo-meetup",
    title: "How to attend your first solo meetup",
    description: "A practical guide to joining a Minglos social meetup on your own, from choosing an activity to meeting your group.",
    sections: [
      { question: "Can I go to a meetup alone?", answer: "Yes. Minglos is designed for people coming solo. Choose an activity you enjoy, request a seat and follow the instructions for your confirmed meetup." },
      { question: "How do I choose a meetup?", answer: "Start with an activity you already like, such as board games, a café meetup or a workshop. Check the date, public meeting area, price, audience and host information on the event page." },
      { question: "What should I say when I arrive?", answer: "Introduce yourself and say you are there for the Minglos meetup. If a host is assigned, let them know it is your first meetup and ask to be introduced to the group." },
      { question: "Can I bring a friend?", answer: "Some events accept a guest. Check the event's audience, guest option and seat availability before requesting two places." },
    ],
  },
  {
    slug: "find-local-events",
    title: "How to find local events and weekend plans",
    description: "Find upcoming social events by city, date, activity and budget, without relying on outdated listings.",
    sections: [
      { question: "Where can I find things to do near me this weekend?", answer: "Open Minglos Explore, choose your city and browse upcoming meetups. When weekend events are available, the city listing includes a weekend collection." },
      { question: "Which cities does Minglos serve?", answer: "Minglos lists cities with currently published upcoming events. The city links below are generated from the public event catalogue; availability changes as new events are added." },
      { question: "How can I meet new people through activities?", answer: "Choose a recurring interest such as games, fitness, food or creative workshops. Read the event description, request a seat and attend when your booking is confirmed." },
      { question: "What if no events are listed?", answer: "Check Explore again when new plans are published, or browse another city. An empty listing does not mean a meetup is scheduled." },
    ],
  },
  {
    slug: "booking-prices-and-cancellations",
    title: "How Minglos booking, prices and cancellations work",
    description: "Understand seat requests, approval, payment, waitlists and where to check your booking status.",
    sections: [
      { question: "How do I book a Minglos meetup?", answer: "Open an event, sign in, complete the required contact information and submit a seat request. Track the request in Your plans. If a paid event requires payment after approval, follow the checkout instructions." },
      { question: "Are Minglos meetups free?", answer: "Some events have no booking fee; others have a fixed reservation price or estimated costs. Check the event's price, inclusions and any separate food or activity expenses." },
      { question: "What happens if an event is full?", answer: "If a waitlist is open, you can request a place on it. A waitlist request does not guarantee a confirmed seat; check Your plans for updates." },
      { question: "How do I cancel a booking?", answer: "Open Your plans and follow the cancellation action for your request. Refund eligibility depends on the booking status and event terms; review those terms before paying." },
    ],
  },
  {
    slug: "meetup-safety",
    title: "Safety and etiquette at social meetups",
    description: "Learn what to check before a meetup, how to respect other guests and how to contact Minglos support.",
    sections: [
      { question: "How can I prepare for a meetup?", answer: "Check the event page for its date, public area, audience and host status. Confirm meeting instructions in Your plans when eligible, and arrange your own transport." },
      { question: "What are the meetup house rules?", answer: "Respect other guests, arrive on time, ask before sharing photos or contact information, and do not pressure people into dating, selling or unwanted messages." },
      { question: "What if I feel uncomfortable?", answer: "You can leave a meetup. If a host is available, ask them for help, or contact the Minglos support team through Help and safety." },
      { question: "How do I report a concern?", answer: "Use the Help and safety page to find the reporting and contact options. Include the event and relevant details when contacting the team." },
    ],
  },
  {
    slug: "make-new-friends",
    title: "How to make new friends in a new city",
    description: "Find friendly group activities, strangers meetups and ways to meet people in person as an adult.",
    sections: [
      { question: "What is Minglos?", answer: "Minglos is an India-based social meetup platform for finding local group activities and meeting new people in person. Browse the published event calendar by city; availability depends on the dates organizers announce." },
      { question: "How do I meet people when I don't know anyone in a city?", answer: "Start with a shared activity such as board games, a walk or a creative workshop. Choose a solo-friendly event, arrive on time, introduce yourself and ask the group about the activity. Returning to a recurring activity can help you build familiarity." },
      { question: "Is a strangers meetup the same as a blind date?", answer: "No. Friendship meetups are social group experiences, not dating events. Choose a specifically labelled singles or dating event if that is your intention, and respect other guests' boundaries." },
      { question: "Can couples and friends attend together?", answer: "Some activities welcome pairs, and others are designed for solo guests. Check the event's audience, guest policy and available seats before submitting a request." },
      { question: "How do I find real upcoming meetups?", answer: "Choose your city and check the published date, price, audience and booking status. If no dates are listed, the suggested formats are ideas rather than scheduled events. Submit a seat request for a listed event and check Your plans for confirmation." },
    ],
  },
] as const;

export const guidePath = (slug: string) => `/guides/${slug}/`;
