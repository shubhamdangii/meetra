"use client";
import { eventUrl } from "@/lib/events";
import { eventIdFromSegment, isPublicEventId } from "@/lib/public-event-path";
import { getSupabase } from "@/lib/supabase";
import Link from "next/link";
import { useEffect, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const ROUTES = ["event", "events", "ticket", "saved", "profile", "host", "host-profile", "login", "admin", "swipe", "games", "game", "about", "past", "partners", "hosts", "merch", "meetups"];

export default function NotFound() {
  const [path, setPath] = useState("");
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    // repair common broken links: missing trailing slash, doubled base path, missing base path
    let p = pathname.replace(new RegExp(`^(${BASE})+`), BASE);
    if (BASE && !p.startsWith(BASE + "/")) p = BASE + (p.startsWith("/") ? p : "/" + p);
    const [seg, id, ...rest] = p.slice(BASE.length).split("/").filter(Boolean);
    // Old indexed links can fall out of the build. The existing event route still handles their IDs.
    const eventSegment = seg === "e" && rest.length === 1 ? rest[0] : id;
    const expectedCity = seg === "e" && rest.length === 1 ? id : null;
    const eventId = eventSegment ? eventIdFromSegment(eventSegment) : "";
    if (seg === "e" && eventSegment && rest.length <= 1 && isPublicEventId(eventId)) {
      if (!expectedCity && (eventSegment.includes("--") || /^x[0-9]+-/.test(eventSegment))) {
        window.location.replace(BASE + eventUrl(eventId) + hash);
        return;
      }
      // A dated page can leave the sitemap before the booking and memory links expire.
      const sb = getSupabase();
      if (sb) {
        let active = true;
        void sb.from("event_public_links").select("plan:custom_plans(plan_ref,city_slug)").eq("slug", eventSegment).maybeSingle()
          .then(({ data }) => {
            const plan = data?.plan as { plan_ref: string | null; city_slug: string | null } | null | undefined;
            if (active && plan?.plan_ref && (!expectedCity || plan.city_slug === expectedCity)) window.location.replace(BASE + eventUrl(plan.plan_ref) + hash);
            else if (active) setPath(pathname + search);
          }, () => { if (active) setPath(pathname + search); });
        return () => { active = false; };
      }
    }
    if (seg && ROUTES.includes(seg) && !p.endsWith("/")) p += "/";
    if (p !== pathname && seg && ROUTES.includes(seg)) { window.location.replace(p + search + hash); return; }
    setPath(pathname + search);
  }, []);
  return (
    <div className="wrap">
      <section className="page-hero" style={{ textAlign: "center", padding: "90px 0" }}>
        <div style={{ fontSize: 110, lineHeight: 1, marginBottom: 20 }}>🫥</div>
        <h1>404. Looks like a <span className="serif">wrong turn.</span></h1>
        <p style={{ margin: "18px auto 28px" }}>You can still find a great plan.</p>
        <Link className="btn btn-sun" href="/events/">Back to Explore →</Link>
        {path && <p className="muted" style={{ marginTop: 22, fontSize: 12, overflowWrap: "anywhere" }}>Missing page: {path}</p>}
      </section>
    </div>
  );
}
