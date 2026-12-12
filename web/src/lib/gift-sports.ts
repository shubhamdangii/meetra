// Reusable sports templates; never turned into dated public events automatically.
export const GIFT_CITY_AREA = "GIFT City";
export const GIFT_CITY_ADDRESS = "GIFT City, Gandhinagar, Gujarat";
export const GIFT_CITY_SLUGS = ["ahmedabad", "gandhinagar"] as const;

export const GIFT_SPORTS = [
  { key: "pickleball", title: "Pickleball Social", eventType: "Pickleball", emoji: "🏓", seats: 8, time: "18:00", end: "19:30",
    blurb: "Come solo for friendly pickleball doubles. Beginners welcome; learn the rules, rotate partners and meet new people.",
    steps: ["Meet the group and warm up", "Learn the scoring and play rotating doubles", "Cool down and catch up"] },
  { key: "turf-cricket", title: "Turf Cricket", eventType: "Turf Cricket", emoji: "🏏", seats: 12, time: "18:00", end: "20:00",
    blurb: "A casual small-sided cricket session with balanced teams, short matches and plenty of chances to bat and bowl.",
    steps: ["Meet the group and split into teams", "Play short overs with rotating batting and bowling", "Finish with a friendly final round"] },
  { key: "badminton", title: "Badminton Doubles", eventType: "Badminton", emoji: "🏸", seats: 8, time: "18:00", end: "19:30",
    blurb: "Relaxed badminton doubles for all levels. Rotate partners and enjoy a friendly session on court.",
    steps: ["Warm up and find your first partner", "Play short doubles matches and rotate partners", "Cool down together"] },
  { key: "padel", title: "Padel Social", eventType: "Padel", emoji: "🎾", seats: 8, time: "18:00", end: "19:30",
    blurb: "Try padel on an enclosed court with friendly doubles and rotating teams. First-timers are welcome.",
    steps: ["Meet and learn the basic rules, including the walls", "Play short doubles games with rotating partners", "Cool down and share tips"] },
  { key: "tennis", title: "Tennis Social", eventType: "Tennis", emoji: "🎾", seats: 8, time: "17:00", end: "18:30",
    blurb: "A relaxed tennis session with warm-up rallies and friendly doubles for players of different skill levels.",
    steps: ["Warm up with gentle rallies", "Play short doubles games", "Rotate partners and finish with a cooldown"] },
  { key: "table-tennis", title: "Table Tennis Social", eventType: "Table Tennis", emoji: "🏓", seats: 8, time: "18:00", end: "19:30",
    blurb: "Quick, friendly table tennis games with rotating opponents and a casual doubles round.",
    steps: ["Meet and warm up with rallies", "Rotate through short singles games", "Try doubles and finish together"] },
  { key: "turf-football", title: "Turf Football", eventType: "Turf Football", emoji: "⚽", seats: 10, time: "18:00", end: "19:30",
    blurb: "Small-sided football with balanced teams, friendly play and no need to bring a squad.",
    steps: ["Meet, warm up and form teams", "Play short five-a-side games with rotations", "Cool down and catch up"] },
  { key: "basketball", title: "Basketball 3v3", eventType: "Basketball", emoji: "🏀", seats: 12, time: "17:00", end: "18:30",
    blurb: "Friendly half-court basketball with rotating three-person teams and a relaxed pace for all levels.",
    steps: ["Warm up with shooting and passing", "Play short 3v3 games and rotate teams", "Finish with a friendly shooting challenge"] },
] as const;

export const GIFT_SPORTS_TEMPLATES = GIFT_SPORTS.map(s => ({
  ...s, key: "gift-sports-" + s.key, title: s.title,
  image: "/images/gift-sports/" + s.key + "-editorial.webp",
  blurb: s.blurb + " Court and equipment charges, if any, are separate; exact venue and arrangements will be confirmed before the event.",
  price: "0", price_type: "free" as const, category: "sports" as const, area: GIFT_CITY_AREA, address: GIFT_CITY_ADDRESS,
  tags: "Beginner-friendly, Sports, Come solo",
}));

export function sportCoverOptions(type: string): { src: string; label: string }[] {
  const sport = GIFT_SPORTS_TEMPLATES.find(s => s.eventType === type);
  return sport ? [{ src: sport.image, label: sport.eventType + " · Illustrated cover" }] : [];
}

/** Replace old generated sports defaults while preserving uploaded event posters. */
export function sportEventCover(type: string | null | undefined, current: string | null | undefined) {
  const sport = GIFT_SPORTS_TEMPLATES.find(s => s.eventType === type);
  return sport && (!current || (current.startsWith("/images/gift-sports/") || current.startsWith("/images/events/"))) ? sport.image : current;
}
