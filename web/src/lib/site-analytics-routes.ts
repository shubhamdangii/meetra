/** Coarse page groups only, never transmit the original path or query parameters. */
export const analyticsPageGroup = (pathname: string) => {
  const [first="",second] = pathname.split("/").filter(Boolean);
  if(["admin","host","login","auth","ticket","door","account"].includes(first)) return null;
  if(first==="events" && second) return "event";
  if(first==="meetups" || first==="guides") return "explore";
  return ({"":"home",events:"explore",event:"event",e:"event",saved:"plans",profile:"profile",discover:"discover",swipe:"discover",past:"past"} as Record<string,string>)[first] ?? "other";
};
