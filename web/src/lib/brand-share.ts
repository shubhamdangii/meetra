/** Static, non-personal previews for links with no public cover photo. */
export const BRAND_PREVIEWS = {
  home: { title: "Come solo.", subtitle: "Meet your people.", eyebrow: "SOCIAL MEETUPS · MINGLOS" },
  saved: { title: "Your Plans", subtitle: "& Passes", eyebrow: "YOUR NEXT MEETUP" },
  ticket: { title: "Your Door", subtitle: "Pass", eyebrow: "MINGLOS · ENTRY PASS" },
  login: { title: "Let's Meet", subtitle: "In Real Life.", eyebrow: "SIGN IN TO MINGLOS" },
  profile: { title: "Your Minglos", subtitle: "Profile", eyebrow: "YOUR ACCOUNT" },
  play: { title: "Play With", subtitle: "Friends", eyebrow: "ONLINE GAME ROOMS" },
  game: { title: "Game Night", subtitle: "Starts Here.", eyebrow: "MINGLOS · GAMES" },
  chat: { title: "Community", subtitle: "Chat", eyebrow: "MINGLOS · CONNECT" },
  event: { title: "Meet New", subtitle: "People", eyebrow: "MINGLOS · MEETUPS" },
  "host-profile": { title: "Meet Your", subtitle: "Host", eyebrow: "MINGLOS · HOSTS" },
  "event-photos": { title: "Meetup", subtitle: "Memories", eyebrow: "MINGLOS · PHOTO DIARIES" },
  guide: { title: "Meetup", subtitle: "Guides", eyebrow: "MINGLOS · FIRST-TIMER ANSWERS" },
} as const;
export type BrandPreview = keyof typeof BRAND_PREVIEWS;
export const brandPreviewPath = (key:BrandPreview) => `/share/brand-${key}/image.jpg?v=8`;
