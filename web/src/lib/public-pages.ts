import { HOME_DESCRIPTION } from "./seo";

export const PUBLIC_PAGES = {
  home: { path: "/", description: HOME_DESCRIPTION, source: "/og.png" },
  explore: { path: "/events/", title: "Upcoming meetups & things to do", description: "Find hosted dinners, game nights, sports, workshops and weekend trips. Browse dates and places and request a seat for a meetup you can come to solo.", source: "/images/template-covers/boards-and-chai/2.webp" },
  discover: { path: "/swipe/", title: "Discover meetup ideas", description: "Swipe through ideas for dinners, games, workshops and other things to do. Vote for the plans you want Minglos to host and see what others are picking.", source: "/images/template-covers/cake-painting/2.webp" },
  games: { path: "/games/", title: "Free Party Games Online & With Friends", description: "Play Mafia, Dumb Charades, Antakshari and conversation cards. Use one phone or create an online room with friends for supported games.", source: "/images/games/first-table.webp" },
  past: { path: "/past/", title: "Past Minglos meetups & memories", description: "Revisit past Minglos meetups. See real event photos, guest feedback and the people who hosted, wherever those details are available.", source: "/images/recaps/gouransh-live-bhilwara/2.webp" },
  "gouransh-live": { path: "/past/goransh-live/", title: "Gouransh Is Live · Bhilwara", description: "Photos and guest memories from Gouransh Is Live, a Minglos meetup in Bhilwara.", source: "/images/recaps/gouransh-live-bhilwara/1.webp" },
  creator: { path: "/host/", title: "Host a Meetup in Your City · Apply to Minglos", description: "Want to organise social events or host a game night? Apply to become a Minglos host in your city. Share an idea and coordinate with the team.", source: "/images/recaps/shaam-mastani-past/1.webp" },
  hosts: { path: "/hosts/", title: "Meet your Minglos hosts", description: "Meet the hosts behind Minglos meetups. Browse public host profiles and see what they’re hosting next.", source: "/images/template-covers/boards-and-chai/2.webp" },
  guides: { path: "/guides/", title: "Social meetup guides & first-timer answers", description: "Practical answers on meeting new people, finding local events, booking seats and meetup safety.", source: "/images/template-covers/book-swap/2.webp" },
  about: { path: "/about/", title: "What Is Minglos? Meet New People & Make Friends", description: "Discover how Minglos social meetups work: find a local activity, request a seat, check confirmation and meet new people in real life.", source: "/images/template-covers/book-swap/2.webp" },
  safety: { path: "/safety/", title: "Meetup help & safety", description: "Read Minglos house rules, find answers about your first meetup and learn how to contact support or report a concern.", source: "/images/template-covers/pottery-and-chai/2.webp" },
  merch: { path: "/merch/", title: "Minglos merch · Drop 01", description: "Explore Minglos Drop 01. Find oversized tees, hoodies, bags and accessories and register interest in your favourite pieces.", source: "/images/merch/strangers-to-friends-hoodie-cover.webp" },
  partners: { path: "/partners/", title: "Partner with Minglos · Brands & venues", description: "Work with Minglos to host meetups at your café, studio or venue. Explore event partnerships, sponsorships and private team socials.", source: "/images/recaps/shaam-mastani-past/2.webp" },
  santa: { path: "/santa/", title: "Online Secret Santa draw", description: "Create a Secret Santa room, invite your group and draw names privately. Each person sees their own match on their phone.", source: "/images/games/secret-santa.webp" },
} as const;

export const shareImagePath = (key: string) => `/share/${key}/image.jpg?v=6`;
export const gamePath = (id: string) => `/games/${id}/`;
export const merchPath = (id: string) => `/merch/${id}/`;
