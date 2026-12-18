const SITE = "https://minglos.in";
const cities = {
  bhilwara: "Bhilwara",
  jaipur: "Jaipur",
  ahmedabad: "Ahmedabad/Gandhinagar",
  gandhinagar: "Ahmedabad/Gandhinagar",
} as const;

type City = keyof typeof cities;
type Intent =
  | { kind: "events"; city?: City }
  | { kind: "menu" | "plans" | "host" | "support" };

export type PublicMeetup = { title: string; plan_ref: string; starts_at: string };

export function assistantIntent(text: string): Intent | undefined {
  const command = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (["hi", "hello", "hey", "menu", "help"].includes(command)) return { kind: "menu" };
  if (["my plans", "my booking", "my bookings", "payment", "pay", "pass", "qr"].includes(command)) {
    return { kind: "plans" };
  }
  if (["host", "become a host"].includes(command)) return { kind: "host" };
  if (["support", "human", "talk to a human"].includes(command)) return { kind: "support" };
  const match = /^(?:events|meetups|plans)(?: (bhilwara|jaipur|ahmedabad|gandhinagar))?$/.exec(command);
  if (match) return { kind: "events", city: match[1] as City | undefined };
}

export function pilotRecipients(value: string): Set<string> {
  return new Set(value.split(",").map((item) => item.trim().replace(/^\+/, ""))
    .filter((item) => /^[1-9]\d{7,14}$/.test(item)));
}

export function eventQuery(city: City | undefined, now: Date) {
  return {
    city: city === "gandhinagar" ? "ahmedabad" : city,
    after: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    limit: 5,
  };
}

const eventTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});

export function assistantReply(intent: Intent, meetups?: PublicMeetup[]): string {
  switch (intent.kind) {
    case "menu":
      return "Hey! I’m Minglos’ automated assistant 👋\n\nReply EVENTS, MY PLANS, HOST or SUPPORT. Try EVENTS BHILWARA for local meetups.";
    case "plans":
      return `Sign in to Your Plans to see your booking, any payment due, or your QR pass.\n${SITE}/saved/`;
    case "host":
      return `Want to host a meetup? Apply or open Host Studio here.\n${SITE}/host/`;
    case "support":
      return `Need a person? Here’s how to contact the Minglos team.\n${SITE}/safety/#contact`;
    case "events": {
      const explore = `${SITE}/events/`;
      if (!meetups) return `I couldn’t load meetups here. Check Explore for the latest.\n${explore}`;
      const where = intent.city ? ` in ${cities[intent.city]}` : "";
      if (!meetups.length) return `No upcoming meetups returned${where} right now. Check Explore for updates.\n${explore}`;
      return [
        `Upcoming meetups${where} 👇`,
        ...meetups.map((m) => `${m.title.replace(/\s+/g, " ").trim().slice(0, 100)} · ${eventTime.format(new Date(m.starts_at))} IST\n${SITE}/event/?id=${encodeURIComponent(m.plan_ref)}`),
        "Open a meetup to check seats and request a spot.",
      ].join("\n\n");
    }
  }
}
