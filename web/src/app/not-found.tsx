"use client";
import { eventUrl } from "@/lib/events";
import { eventIdFromSegment, isPublicEventId } from "@/lib/public-event-path";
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
    const eventId = id ? eventIdFromSegment(id) : "";
    if (seg === "e" && id && !rest.length && isPublicEventId(eventId)) {
      window.location.replace(BASE + eventUrl(eventId) + hash);
      return;
    }
    if (seg && ROUTES.includes(seg) && !p.endsWith("/")) p += "/";
    if (p !== pathname && seg && ROUTES.includes(seg)) { window.location.replace(p + search + hash); return; }
    setPath(pathname + search);
  }, []);
  return (
    <div className="wrap">
      <section className="page-hero" style={{ textAlign: "center", padding: "90px 0" }}>
        <div style={{ fontSize: 110, lineHeight: 1, marginBottom: 20 }}>🫥</div>
        <h1>404. Galat gali <span className="serif">aa gaye.</span></h1>
        <p style={{ margin: "18px auto 28px" }}>Plan abhi bhi mil sakta hai.</p>
        <Link className="btn btn-sun" href="/events/">Back to Explore →</Link>
        {path && <p className="muted" style={{ marginTop: 22, fontSize: 12, overflowWrap: "anywhere" }}>Missing page: {path}</p>}
      </section>
    </div>
  );
}
