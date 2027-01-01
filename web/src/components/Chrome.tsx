"use client";
import { responsiveImage } from "@/lib/responsive-images";
// Site header (nav, city picker, account menu), mobile tab bar, profile nudge and footer.
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { lockScroll } from "@/lib/scrollLock";
import dynamic from "next/dynamic";
import Link from "next/link";
import footerStyles from "./FooterNazar.module.css";
import { SplitWordmark } from "./ApprovedMinglosUi";
import { memberInitial } from "@/lib/navigation-presentation";
import { usePathname } from "next/navigation";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { InstallMenuItem } from "./InstallApp";
import { NotificationsSheet, useNotifications } from "./Notifications";
import { NotificationOptIn } from "./NotificationOptIn";
import { useHostIdentity, useHostStatus } from "./host/useIsHost";
import { InviteClaimer } from "./Quests";
import { useApp } from "./AppProvider";
import { setupLeft, useAuth } from "./AuthProvider";
import { CONFIG } from "@/lib/config";
import { gamePath } from "@/lib/public-pages";
import { whatsappDraftLink } from "@/lib/whatsapp-draft";
import { cityName } from "@/lib/events";
import { store } from "@/lib/store";
import { buzz } from "./fx";
import { HOST_DASHBOARD, HOST_CREATE, ownHostProfileHref } from "@/lib/hostNavigation";
import "./host/host-navigation.css";

const MobileAdminInbox = dynamic(() => import("./admin/MobileAdminInbox").then(module => module.MobileAdminInbox));

const LINKS = [
  { key: "events", href: "/events/", label: "Explore", icon: "🔍" },
  { key: "swipe", href: "/swipe/", label: "Discover", icon: "🔥" },
  { key: "past", href: "/past/", label: "Past nights", icon: "📸" },
  { key: "games", href: "/games/", label: "Games", icon: "🎲" },
  { key: "saved", href: "/saved/", label: "Your plans", icon: "♥" },
  { key: "host", href: "/host/", label: "Host", icon: "✨" },
];

/** Approved Minglos brand assets, preserving the compact header proportions. */
export function Logo({ className = "logo", animated = false }: { animated?: boolean; className?: string }) {
  const base = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/images/brand`;
  const src = `${base}/compact.webp`;
  return <Link prefetch={false} className={`${className} brand-wordmark${animated ? " brand-animated" : ""}`} href="/" aria-label={`${CONFIG.brand} home`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {animated ? <SplitWordmark /> : <img src={src} {...responsiveImage(src, "108px")} decoding="async" loading="eager" alt="Minglos" width={108} height={44} />}
  </Link>;
}

const PIN = "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z";

/** Desktop nav: secondary pages grouped under "More" so the bar stays clean. */
const MORE_KEYS = ["past", "games"];
const MORE = [
  ["/past/", "📸", "Past nights", "Photo diaries"], ["/games/", "🎲", "Party games", "Decks, Mafia, Undercover…"],
  ["/hosts/", "🎙️", "Meet the hosts", "Find a host in your city"],
  ["/guides/", "📖", "Meetup guides", "Tips for your first meetup"], ["/safety/", "💬", "Help & safety", "Support and FAQs"],
  ["/partners/", "🤝", "For brands & venues", "Host a series, sponsor, partner"], ["/about/", "💬", "How it works", "Safety, payments, rules"],
] as const;
function MoreMenu({ active, icon = false }: { active: string; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const ref = useOutsideClose(open, () => setOpen(false), trigger);
  const path = usePathname();
  useEffect(() => { if (open) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(); }, [open]);
  useEffect(() => { setOpen(false); }, [path]);
  const on = MORE_KEYS.includes(active) || /^\/(partners|about|hosts|guides|safety)/.test(path ?? "");
  return (
    <div className="more-nav" ref={ref}>
      <button ref={trigger} type="button" aria-label={icon ? "More" : undefined} className={icon ? "menu-btn" : on ? "active" : ""} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? "desktop-more" : undefined} onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }} onClick={() => setOpen((o) => !o)}>{icon ? <Icon d={I.menu} /> : <>More <span aria-hidden="true">▾</span></>}</button>
      <AnimatePresence>{open && (
        <motion.div ref={menu} id="desktop-more" className="more-pop" role="menu" aria-label="More navigation" onKeyDown={e => {
          const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
          const index = items.indexOf(document.activeElement as HTMLElement);
          if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) && items.length) {
            e.preventDefault();
            const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
            items[next]?.focus();
          }
          if (e.key === "Tab") { trigger.current?.focus(); setOpen(false); }
        }} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
          {(icon ? [["/events/", "◇", "Explore meetups", "Find your next plan"], ...MORE] : MORE).map(([href, ic, t, s]) => <Link prefetch={false} key={href} href={href} onClick={() => setOpen(false)} role="menuitem" tabIndex={-1} aria-current={path?.startsWith(href) ? "page" : undefined}><span aria-hidden="true">{ic}</span><div><b>{t}</b><small>{s}</small></div></Link>)}
        </motion.div>
      )}</AnimatePresence>
    </div>
  );
}

/* Line icons for the phone tab bar. */
const I = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  explore: <><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2.2 5-4.8 2 2.2-5z" /></>,
  plans: <><path d="M4 8.5V7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v1.5a2 2 0 0 0 0 4V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4.5a2 2 0 0 0 0-4z" /><path d="M14 6v12" strokeDasharray="2 2" /></>,
  swipe: <><rect x="7" y="4" width="11" height="15" rx="2.5" transform="rotate(8 12.5 11.5)" /><path d="M5.5 7.5 4.6 17a2 2 0 0 0 1.8 2.2l5.6.6" /></>,
  games: <><rect x="3.5" y="5" width="17" height="14" rx="4" /><path d="M8 9v6m-3-3h6m5-2h.01M18 13h.01" /></>,
  me: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
};
const Icon = ({ d }: { d: React.ReactNode }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;

function activeKey(path: string) {
  const p = path.replace(/\/+$/, "/");
  if (p === "/" ) return "home";
  if (p.startsWith("/event") || p.startsWith("/e/") || p.startsWith("/meetups/")) return "events";
  if (p.startsWith("/ticket")) return "saved";
  if (p.startsWith("/host/")) return "host";
  if (p.startsWith("/profile") || p.startsWith("/login") || p.startsWith("/admin")) return "me";
  if (p.startsWith("/game")) return "games";
  return LINKS.find((l) => p.startsWith(l.href))?.key ?? "";
}

function useOutsideClose(open: boolean, close: () => void, trigger?: React.RefObject<HTMLButtonElement | null>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); trigger?.current?.focus(); } };
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open, close, trigger]);
  return ref;
}

const menuMotion = {
  initial: { opacity: 0, y: -8, scale: 0.97 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6, scale: 0.98 },
  transition: { duration: 0.16 },
};

const MENU_ICON: Record<string, React.ReactNode> = {
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.3 3.2-5 7-5s6.2 1.7 7 5"/></>,
  ticket: <><path d="M4 8V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2.5 2.5 0 0 0 0-5Z"/><path d="M13 5v2m0 4v2m0 4v2"/></>,
  game: <><path d="M6 10h12a3 3 0 0 1 2.9 3.7l-1 4A2.5 2.5 0 0 1 16 19l-2.4-2h-3.2L8 19a2.5 2.5 0 0 1-3.9-1.3l-1-4A3 3 0 0 1 6 10Z"/><path d="M7 13v4m-2-2h4m6-1h.01M17 16h.01"/></>,
  discover: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4m-1.8-7.2-2.1 4.5-4.5 2.1 2.1-4.5z"/></>,
  logout: <><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
};
function MenuIcon({ name }: { name: string }) { return <svg className="acct-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{MENU_ICON[name]}</svg>; }

// Curated, locally optimized city-selector covers. Other cities use their configured photo.
const CITY_SELECTOR_COVERS: Record<string, string> = {
  bhilwara: "bhilwara", jaipur: "jaipur", delhi: "delhi", ahmedabad: "ahmedabad", mumbai: "mumbai",
};

// Show the city list immediately. Covers load independently, with a letter
// fallback if an image is missing or cannot be downloaded.
function CityCover({ src, name, title }: { src?: string | null; name: string; title?: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} {...responsiveImage(src,"(max-width:600px) 140px, 180px")} alt="" title={title} decoding="async" loading="lazy" onError={() => setFailed(true)} />
    : <span className="mg-city-fallback" aria-hidden="true">{name.slice(0, 1)}</span>;
}

function CityPicker({ footer = false }: { footer?: boolean }) {
  const { city, setCity, ready, cityResolved, cities, cityEventSummary, locateCity } = useApp();
  const [open, setOpen] = useState(false);
  const keyboardFocus = useRef(false);
  const [cityQuery, setCityQuery] = useState("");
  const trigger = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const unlock = lockScroll();
    panel.current?.focus({ preventScroll: true });
    return () => {
      unlock();
      if (keyboardFocus.current) trigger.current?.focus({ preventScroll: true });
      else trigger.current?.blur();
    };
  }, [open]);

  const selectedCity = ready && city ? cityName(city) : "City";
  const liveCities = (open ? cities : []).filter(c => c.is_live).sort((a,b) => a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }));
  const matches = liveCities.filter(c => c.name.toLowerCase().includes(cityQuery.trim().toLowerCase()));
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  function close() { setOpen(false); }
  const openPicker = (keyboard: boolean) => {
    keyboardFocus.current = keyboard;
    setCityQuery("");
    setOpen(true);
  };
  return (
    <div className={footer ? footerStyles.cityPicker : "city-select"}>
      {footer ? (
        <Link ref={node => { trigger.current = node; }} prefetch={false} href="/meetups/" className={footerStyles.cityLink} data-pointer-focus={open && !keyboardFocus.current ? "true" : undefined} aria-haspopup="dialog" aria-expanded={open} onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); openPicker(event.detail === 0);
        }}>Other city meetups <span aria-hidden="true">↗︎</span></Link>
      ) : (
        <button ref={node => { trigger.current = node; }} className="city-btn" type="button" title={selectedCity} aria-label={ready && city ? undefined : "Choose city"} aria-haspopup="dialog" aria-expanded={open} onClick={event => openPicker(event.detail === 0)}>
          <svg className="city-pin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PIN} /></svg>
          <span className="city-label">{selectedCity.includes("/") ? selectedCity.split("/").map((part,i) =>
            <span className="city-part" key={i}>{i>0 && <span className="city-slash"> / </span>}{part.trim()}</span>) : selectedCity}</span><i className="caret" aria-hidden="true">▾</i>
        </button>
      )}
      {open && createPortal(
        <div className="mg-city-overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div ref={panel} tabIndex={-1} className="mg-city-dialog" data-ui-polish="city-dialog" role="dialog" aria-modal="true" aria-label="Choose your city" onKeyDown={e => {
            if (e.key === "Escape") { keyboardFocus.current = true; e.preventDefault(); close(); }
            if (e.key !== "Tab") return;
            keyboardFocus.current = true;
            const items = Array.from(panel.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input") ?? []);
            const first = items[0], last = items[items.length - 1];
            if (!first || !last) return;
            if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }}>
            <header className="mg-city-heading">
              <h2>Choose your city</h2>
              <button className="mg-city-close" type="button" aria-label="Close city selector" onClick={close}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
            </header>
            <label className="mg-city-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" value={cityQuery} onChange={e => setCityQuery(e.target.value)} placeholder="Search city" aria-label="Search city" /></label>
            {locateCity && <button type="button" className="btn btn-white btn-sm" onClick={() => { locateCity(); close(); }}>Use my location</button>}
            <div className="mg-city-list">
              {matches.map(c => {
                const cover = CITY_SELECTOR_COVERS[c.slug];
                const src = cover ? base + "/images/cities/" + cover + "-selector.webp" : c.image_url;
                const checked = city === c.slug;
                const summary = cityEventSummary(c.slug);
                return <button key={c.slug} type="button" aria-current={checked ? "true" : undefined} className="mg-city-card" data-city={c.slug}
                  onClick={() => { close(); setCity(c.slug); }}>
                  <span className="mg-city-cover">
                    <CityCover key={src ?? c.slug} src={src} name={c.name} title={c.slug === "bhilwara" ? "Bajrang Circle, AI-generated illustration" : undefined} />
                    {checked && <span className="mg-city-selected">Selected</span>}
                    {c.is_new && <span className="city-new mg-city-new">New</span>}
                  </span>
                  <span className="mg-city-copy"><span className="mg-city-label"><span className="mg-city-name">{c.name.replace(/\s*\/\s*/g, " / ")}</span>{summary && <span className="mg-city-week">{summary}</span>}</span>{checked && <span className="mg-city-check" aria-label="Selected">✓</span>}</span>
                </button>;
              })}
              {!matches.length && <p className="mg-city-empty" role="status">{!cityResolved ? "Finding cities…" : liveCities.length ? "No cities match your search." : <>No cities could be loaded. <button type="button" className="linkish" onClick={() => location.reload()}>Retry</button></>}</p>}
            </div>
            <button className="mg-city-done" type="button" onClick={close}>Done</button>
          </div>
        </div>, document.body
      )}
    </div>
  );
}

function MemberAvatar({ name, photo }: { name?: string | null; photo?: string | null }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const initial = memberInitial(name);
  if (photo && failedPhoto !== photo) return <img src={photo} alt="" decoding="async" onError={() => setFailedPhoto(photo)} />;
  return initial ? <span>{initial}</span> : <span aria-hidden="true"><MenuIcon name="user" /></span>;
}

function AccountSlot({ adminCompact = false }: { adminCompact?: boolean }) {
  const { enabled, ready, session, me, logout, loggingOut, team } = useAuth();
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const notes = useNotifications();
  const [sheet, setSheet] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const host = useHostIdentity();
  const hostProfileHref = host ? ownHostProfileHref(host) : null;
  const isHost = host?.status === "active";
  const trigger = useRef<HTMLButtonElement>(null);
  const ref = useOutsideClose(open, () => setOpen(false), trigger);
  const path = usePathname() ?? "/";
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [open, ref]);
  const accountId = session?.user.id;
  useEffect(() => { setOpen(false); setSheet(false); setInboxOpen(false); }, [path, accountId, adminCompact]);
  if (!enabled) return null;
  if (!ready && !session) return <span className="btn btn-ink btn-sm login-btn account-placeholder" role="status" aria-label="Loading account" aria-busy="true"><span aria-hidden="true">Log in</span></span>;
  if (!session) return <Link prefetch={false} className="btn btn-ink btn-sm login-btn" href="/login/" aria-label="Log in or sign up">Log in</Link>;
  const name = me?.display_name || "Your account";
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <motion.button ref={trigger} whileTap={{ scale: 0.92 }} className={`avatar-btn ${!me || me.avatar_url ? "account-pending" : ""} ${me && me.profile_score < 70 && !notes.unread ? "todo" : ""}`} aria-haspopup="menu" aria-expanded={open} aria-label={notes.unread ? `Your account, ${notes.unread} unread notification${notes.unread === 1 ? "" : "s"}` : "Your account"} aria-describedby={typeof me?.profile_score === "number" && Number.isFinite(me.profile_score) ? "mg-mobile-priority" : undefined} onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }} onClick={() => setOpen((o) => !o)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <MemberAvatar name={me?.display_name} photo={me?.avatar_url} />
        {typeof me?.profile_score === "number" && Number.isFinite(me.profile_score) && <span id="mg-mobile-priority" className="mg-mobile-priority" title="Booking priority"><small>Priority</small><b>{me.profile_score}%</b></span>}
        {notes.unread > 0 && <span className="avatar-badge" aria-label={`${notes.unread} new notifications`}>{notes.unread > 9 ? "9+" : notes.unread}</span>}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div className="city-menu account-menu open" role="menu" aria-label="Your account" {...menuMotion}
            onBlur={e => { if (e.relatedTarget && !ref.current?.contains(e.relatedTarget)) setOpen(false); }}
            onKeyDown={e => {
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
              const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')).filter(item => item.getClientRects().length);
              if (!items.length) return;
              e.preventDefault();
              const index = items.indexOf(document.activeElement as HTMLElement);
              const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
              items[next].focus();
            }}>
            <div className="acct-menu-items">
              <div className="acct-head">
                <span className="acct-avatar"><MemberAvatar name={me?.display_name} photo={me?.avatar_url} /></span>
                <span className="acct-who"><b>{name}</b><small>Booking priority</small><span className="acct-progress"><i style={{ width: `${me?.profile_score ?? 0}%` }} /></span></span>
                <b className="acct-score">{me?.profile_score ?? 0}<small>%</small></b>
              </div>
              {isHost && <div className="acct-host-section" role="group" aria-label="Host workspace">
                <div className="acct-host-label"><span aria-hidden="true">✓</span> Verified Host</div>
                <Link className="acct-host-main" href={HOST_DASHBOARD} role="menuitem" onClick={() => setOpen(false)}><MenuIcon name="dashboard"/><span><b>Host Dashboard</b><small>Manage events, guests &amp; QR posters</small></span><i aria-hidden="true">›</i></Link>
                {hostProfileHref && <Link href={hostProfileHref} role="menuitem" onClick={() => setOpen(false)}><MenuIcon name="user"/><span>My Host Profile</span><i aria-hidden="true">›</i></Link>}
                <Link href={HOST_CREATE} role="menuitem" onClick={() => setOpen(false)}><MenuIcon name="plus"/><span>Create an Event</span><i aria-hidden="true">›</i></Link>
              </div>}
              {isHost && <div className="acct-section-label">Personal account</div>}
              <button type="button" role="menuitem" aria-haspopup="dialog" className={sheet ? "current" : ""} onClick={() => { setOpen(false); setSheet(true); }}><MenuIcon name="bell"/><span>Notifications</span>{notes.unread > 0 && <small className="nt-count">{notes.unread}</small>}</button>
              <div className="acct-divider" />
              <Link href="/profile/" role="menuitem" className={path.startsWith("/profile") ? "current" : ""} onClick={() => setOpen(false)}><MenuIcon name="user"/><span>{isHost ? "My personal profile" : "My profile"}</span>{me && !me.profile_complete && <small className="dot">●</small>}</Link>
              <Link href="/saved/" role="menuitem" className={path.startsWith("/saved") || path.startsWith("/ticket") ? "current" : ""} onClick={() => setOpen(false)}><MenuIcon name="ticket"/><span>Your plans &amp; passes</span></Link>
              <Link href="/games/" role="menuitem" className={path.startsWith("/games") || path.startsWith("/game") ? "current" : ""} onClick={() => setOpen(false)}><MenuIcon name="game"/><span>Party games</span></Link>
              <Link href="/swipe/" role="menuitem" className={path.startsWith("/swipe") ? "current" : ""} onClick={() => setOpen(false)}><MenuIcon name="discover"/><span>Discover plans</span></Link>
              {team && adminCompact && <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => { setOpen(false); setInboxOpen(true); }}><MenuIcon name="bell"/><span>Admin inbox</span></button>}
              {team && <Link href="/admin/" role="menuitem" onClick={() => setOpen(false)}><MenuIcon name="user"/><span>{team.is_super ? "Admin desk" : "City desk"}</span><small>{team.is_super ? "Team" : team.cities.join(", ")}</small></Link>}
            </div>
            <div className="acct-menu-footer">
              <div className="acct-divider" />
              <button role="menuitem" className="acct-logout" disabled={loggingOut} onClick={async () => {
                try {
                  await logout();
                  setOpen(false);
                  toast("Logged out ✓ See you soon");
                } catch {
                  toast("Couldn’t log out. Please try again.");
                }
              }}><MenuIcon name="logout"/><span>{loggingOut ? "Logging out…" : "Log out"}</span></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <NotificationsSheet open={sheet} onClose={() => setSheet(false)} n={notes} returnFocusRef={trigger} />
      {team && adminCompact && <MobileAdminInbox main={team.is_super} icon={<MenuIcon name="user" />} controlledOpen={inboxOpen} onControlledClose={() => setInboxOpen(false)} returnFocusRef={trigger} />}
    </div>
  );
}

function ProfileNudge() {
  const { session, me } = useAuth();
  const path = usePathname();
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(store.get("mt-nudge-off", 0) > Date.now()); }, []);
  const left = setupLeft(me);
  if (hidden || !session || !me || (!left && me.profile_score >= 70) || /\/(profile|admin|login|swipe|ticket|chat|saved|event)\/?$/.test(path)) return null;
  const close = () => { store.set("mt-nudge-off", Date.now() + 3 * 864e5); setHidden(true); }; // back in 3 days
  return (
    <motion.div className="nudge" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}>
      <div className="wrap">
        {left ? <><span>👋 Finish your profile: {4 - left} of 4 done</span><Link className="btn btn-sun btn-sm" href="/profile/?welcome=1">Complete profile →</Link></>
          : <><span>Profile score {me.profile_score}/100</span><Link className="btn btn-sun btn-sm" href="/profile/">Complete profile →</Link></>}
        <button type="button" className="nudge-x" onClick={close} aria-label="Hide this reminder">×</button>
      </div>
    </motion.div>
  );
}

function TabBar({ active, compact = false, adminCompact = false }: { active: string; compact?: boolean; adminCompact?: boolean }) {
  const { session, enabled, ready, team } = useAuth();
  const path = usePathname();
  // keyboard open (a text field focused) → hide the bar instead of letting it float up over the page
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isField = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select") || t.isContentEditable);
    const on = (e: FocusEvent) => { if (isField(e.target)) setTyping(true); };
    const off = () => setTimeout(() => setTyping(isField(document.activeElement)), 60);
    document.addEventListener("focusin", on); document.addEventListener("focusout", off);
    return () => { document.removeEventListener("focusin", on); document.removeEventListener("focusout", off); };
  }, []);
  // A focused field that is removed from the page (login form after a successful login, a closed form) never fires focusout in WebKit,
  // which left the bar hidden for good. Re-check what is really focused whenever the page or the login changes.
  useEffect(() => {
    const isField = (t: Element | null) => t instanceof HTMLElement && (t.matches("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select") || t.isContentEditable);
    const id = setTimeout(() => setTyping(isField(document.activeElement)), 80);
    return () => clearTimeout(id);
  }, [path, session]);
  // every tab tap lands at the top of the page (same tab again = scroll up)
  const signedInTabs = [
    { key: "home", href: "/", label: "Home", d: I.home },
    { key: "events", href: "/events/", label: "Explore", d: I.explore },
    { key: "saved", href: "/saved/", label: "Your plans", d: I.plans, big: true },
    { key: "swipe", href: "/swipe/", label: "Discover", d: I.swipe },
    { key: "me", href: session || !ready ? "/profile/" : "/login/", label: session || !ready ? "Account" : "Log in", d: I.me },
  ];
  // Keep login accessible in the same position as the signed-in account. Games remain in More.
  const guestTabs = [
    signedInTabs[0], signedInTabs[1], signedInTabs[2],
    signedInTabs[3], signedInTabs[4],
  ];
  const tabs = session ? signedInTabs : guestTabs;
  const [reading, setReading] = useState(false);
  useEffect(() => {
    setReading(false);
    let last = Math.max(0, window.scrollY);
    const scroll = () => {
      // Clamp iOS bounce and require a deliberate downward scroll to hide tabs.
      const end = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.min(end, Math.max(0, window.scrollY));
      if (y <= 64 || end - y <= 16 || y <= last - 12) {
        setReading(false);
      } else if (y >= last + 36) {
        setReading(true);
      } else {
        return;
      }
      last = y;
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [path]);
  return (
    <nav onFocus={() => setReading(false)} className={`tabbar${compact ? " mg-compact-tabs" : ""}${reading ? " reading" : ""}${typing ? " typing" : ""}${tabs.length === 4 ? " tabbar-4" : ""}`} aria-label="Main (mobile)">
      {tabs.map((t) => {
        const on = active === t.key;
        if (t.key === "me" && session && team) return adminCompact ? null : <MobileAdminInbox key={session.user.id} main={team.is_super} icon={<Icon d={t.d} />} />;
        return (
          <Link prefetch={false} scroll={false} key={t.key} href={t.href} className={`${on ? "active" : ""}${"big" in t && t.big ? " tab-big" : ""}`} aria-current={on ? "page" : undefined} aria-disabled={t.key === "me" && !ready ? true : undefined} onClick={(event) => { if (t.key === "me" && !ready) { event.preventDefault(); return; } buzz(); }}>
            {on && <i className="tab-bg" aria-hidden="true" />}
            <span><Icon d={t.d} /></span>
            <b>{t.label}</b>
          </Link>
        );
      })}
      {compact && <MobileMenu compact />}
    </nav>
  );
}

/** Phone menu (☰): everything that isn't in the tab bar. */
function MobileMenu({ compact = false, hideOnPhone = false, headerTrigger = false }: { compact?: boolean; hideOnPhone?: boolean; headerTrigger?: boolean }) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const host = useHostIdentity(); const hostSt = host?.status; const isHost = hostSt === "active";
  const hostProfileHref = host ? ownHostProfileHref(host) : null;
  const [mounted, setMounted] = useState(false);
  const path = usePathname();
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { setOpen(false); }, [path]);
  // A portal must close if its trigger disappears across a phone/tablet resize.
  useEffect(() => {
    if (!compact && !hideOnPhone) return;
    const phone = matchMedia("(max-width: 767px)");
    const sync = () => { if (compact !== phone.matches) setOpen(false); };
    sync();
    phone.addEventListener("change", sync);
    return () => phone.removeEventListener("change", sync);
  }, [compact, hideOnPhone]);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const unlock = lockScroll();
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    return () => {
      unlock();
      const button = trigger.current;
      if (button?.getClientRects().length) button.focus({ preventScroll: true });
      else if (compact) requestAnimationFrame(() => {
        // The phone trigger may disappear after resizing or a role/route change.
        const fallback = [...document.querySelectorAll<HTMLElement>(".site-header .menu-btn,.site-header .logo")].find(el => el.getClientRects().length);
        if (document.activeElement === document.body || !document.activeElement?.isConnected) fallback?.focus({ preventScroll: true });
      });
    };
  }, [open, compact]);
  const items = [
    ...(compact ? [["⌂", "Home", "Featured meetups", "/"], ["◇", "Explore meetups", "Find your next plan", "/events/"], ["↗", "Things to do", "Explore your city", "/#around-city"]] : []),
    ...(isHost ? [["🎙️", "Host Dashboard", "Manage your events", HOST_DASHBOARD], ...(hostProfileHref ? [["👤", "My Host Profile", "View your public host profile", hostProfileHref]] : []), ["＋", "Create an Event", "Propose your next event", HOST_CREATE]] : []),
    ["🔥", "Discover", "Swipe through plans", "/swipe/"], ["🎲", "Party games", "Decks, Mafia, Undercover…", "/games/"],
    ["📸", "Past nights", "Photos and stories", "/past/"],
    ["🎙️", "Meet the hosts", "Find a host in your city", "/hosts/"],
    ["📖", "Meetup guides", "Tips for your first meetup", "/guides/"],
    ["💬", "Help & safety", "Support and FAQs", "/safety/"],
    ...(!isHost && hostSt !== undefined ? [hostSt === "none" ? ["✨", "Host a meetup", "Join the host waiting list", "/host/"] : ["🎙️", "Host Dashboard", "Your host status", "/host/"]] : []),
    ["💬", "How it works", "Safety, payments, rules", "/about/"], ["🤝", "Brands & venues", "Partner with us", "/partners/"],
    ...(compact ? [["", "Online rooms", "Play with friends", "/play/"], ["", "Secret Santa", "Gift exchange", "/santa/"], ["", "Contact support", "We are here to help", "/contact/"], ["", "Privacy", "", "/privacy/"], ["", "Terms", "", "/terms/"]] : []),
  ];
  return (
    <>
      <button ref={trigger} type="button" className={compact && !headerTrigger ? "mg-floating-menu" : "menu-btn"} aria-label="Menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setOpen((o) => !o); buzz(); }}><Icon d={I.menu} />{compact && !headerTrigger && <b>Menu</b>}</button>
      {mounted && createPortal(<AnimatePresence>
        {open && (
          <motion.div className={`sheet-bg${compact ? " mg-floating-menu-overlay" : ""}`} initial={compact && reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={compact && reduce ? { duration: 0 } : undefined} onClick={() => setOpen(false)}>
            <motion.nav ref={panel} className={`sheet mg-menu-sheet${compact ? " mg-floating-menu-panel" : ""}`} role="dialog" aria-modal="true" aria-label="More" onClick={(e) => e.stopPropagation()} onKeyDown={e => {
              if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; }
              if (e.key !== "Tab") return;
              const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') ?? []);
              if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1)?.focus(); }
              else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0]?.focus(); }
            }}
              initial={compact && reduce ? false : { y: compact ? 12 : "100%", ...(compact ? { opacity: 0, scale: .98 } : {}) }} animate={{ y: 0, ...(compact ? { opacity: 1, scale: 1 } : {}) }} exit={{ y: compact ? 12 : "100%", ...(compact ? { opacity: 0, scale: .98 } : {}) }} transition={compact ? { duration: reduce ? 0 : .18 } : { type: "spring", stiffness: 380, damping: 36 }}
              >
              {compact ? <div className="mg-floating-menu-heading"><strong>Minglos</strong><button type="button" className="mg-menu-close" onClick={() => setOpen(false)} aria-label="Close menu"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div> : <><span className="sheet-grab" aria-hidden="true" /><button type="button" className="btn btn-white btn-sm mg-menu-close" onClick={() => setOpen(false)}>Close menu</button></>}
              {items.map(([em, t, sub, href], i) => (
                <motion.div key={href} initial={compact ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={compact ? { duration: 0 } : { delay: 0.018 * Math.min(i, 5) }}>
                  <Link prefetch={false} href={href} className="sheet-item" aria-current={(compact ? href === "/" ? path === "/" : !href.includes("#") && path?.startsWith(href) : path?.startsWith(href)) ? "page" : undefined} onClick={() => setOpen(false)}>{!compact && <span aria-hidden="true">{em}</span>}<b>{t}{!compact && <small>{sub}</small>}</b><i aria-hidden="true">{compact ? "›" : "→"}</i></Link>
                </motion.div>
              ))}
              <InstallMenuItem />
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </>
  );
}

function usePageStart(path: string) {
  const previous = useRef(path);
  const activePath = useRef("");
  const positions = useRef(new Map<string, number>());
  const traversal = useRef<{ href: string; y: number | undefined } | null>(null);
  const frame = useRef(0);
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoring = useRef(false);
  const key = () => location.pathname + location.search;
  function remember() {
    if (restoring.current || traversal.current || activePath.current !== location.pathname) return;
    const k = key();
    positions.current.delete(k);
    positions.current.set(k, window.scrollY);
    if (positions.current.size > 80) {
      const oldest = positions.current.keys().next().value;
      if (oldest !== undefined) positions.current.delete(oldest);
    }
  }
  function cancelRestore() {
    if (restoreTimer.current !== null) clearTimeout(restoreTimer.current);
    restoreTimer.current = null;
    restoring.current = false;
    cancelAnimationFrame(frame.current);
  }
  function restore(y: number) {
    cancelRestore();
    restoring.current = true;
    const target = Math.max(0, y);
    const deadline = performance.now() + 3500;
    let settled = 0;
    const retry = () => {
      if (!restoring.current) return;
      const max = Math.max(0, (document.scrollingElement?.scrollHeight ?? 0) - window.innerHeight);
      const reachable = max >= target - 2;
      if (reachable || performance.now() >= deadline) {
        const next = Math.min(target, max);
        if (Math.abs(window.scrollY - next) > 2) {
          window.scrollTo({ top: next, behavior: "instant" });
          settled = 0;
        } else {
          settled++;
        }
      } else settled = 0;
      // Next's router and an asynchronously rendered grid may change the height
      // after the first paint. Wait briefly for the saved position to settle.
      if (settled >= 3 || performance.now() >= deadline) {
        cancelRestore();
        remember();
      } else restoreTimer.current = setTimeout(retry, 100);
    };
    retry();
  }
  useLayoutEffect(() => {
    activePath.current = location.pathname;
    const onHistory = () => {
      cancelRestore();
      if (location.pathname === activePath.current || location.hash) {
        traversal.current = null;
        return;
      }
      traversal.current = { href: location.href, y: positions.current.get(key()) };
    };
    function onLink(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
          event.defaultPrevented || !(event.target instanceof Element)) return;
      const a = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin || to.hash || a.getAttribute("aria-disabled") === "true") return;
      cancelRestore();
      traversal.current = null;
      remember();
      if (!a.closest("header,nav,footer,.sheet,.account-menu,.more-pop")) return;
      if (to.pathname.replace(/\/$/, "") === location.pathname.replace(/\/$/, "")) {
        const animate = window.scrollY > 0 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        frame.current = requestAnimationFrame(() => {
          if (!location.hash) window.scrollTo({ top: 0, behavior: animate ? "smooth" : "instant" });
        });
      }
    }
    const interrupt = () => { if (restoring.current) { cancelRestore(); remember(); } };
    const onKey = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) interrupt();
    };
    window.addEventListener("popstate", onHistory, true);
    window.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("wheel", interrupt, { passive: true });
    window.addEventListener("touchstart", interrupt, { passive: true });
    window.addEventListener("pointerdown", interrupt, { passive: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onLink, true);
    return () => {
      cancelRestore();
      window.removeEventListener("popstate", onHistory, true);
      window.removeEventListener("scroll", remember);
      window.removeEventListener("wheel", interrupt);
      window.removeEventListener("touchstart", interrupt);
      window.removeEventListener("pointerdown", interrupt);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onLink, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (previous.current === path) return;
    previous.current = path;
    activePath.current = location.pathname;
    const back = traversal.current;
    traversal.current = null;
    cancelRestore();
    if (location.hash) return;
    if (back?.href === location.href) {
      if (back.y !== undefined) restore(back.y);
      return; // A previously unseen entry is left to the browser's native restoration.
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    remember();
  }, [path]);
}

/** Homepage-only glass navigation. Keep actual location separate from hover/focus
 * so the sliding highlight does not change aria-current or the link destinations. */
function HomeGlassNav({ hostSt }: { hostSt: ReturnType<typeof useHostStatus> }) {
  const path = usePathname();
  const home = path === "/";
  const [section, setLocation] = useState("#deck");
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const sync = () => setLocation(window.location.hash === "#around-city" ? "#around-city" : "#deck");
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [home]);
  const items = [
    ["#deck", "Plans"], ["/swipe/", "Discover"], ["#around-city", "Things to do"],
    ["/games/", "Games"], ["/guides/", "Guides"], ["/partners/", "Partner"],
    [hostSt === "active" ? HOST_DASHBOARD : "/host/", hostSt === "active" ? "Host Dashboard" : "Host"],
    ["/about/", "About"],
  ];
  const location = home ? section : items.find(([href]) =>
    !href.startsWith("#") && path.split("/")[1] === href.split("/")[1]
  )?.[0];
  const preview = hover ?? focus;
  const highlighted = items.some(([href]) => href === preview) ? preview : location;
  useLayoutEffect(() => {
    const bar = nav.current;
    const link = bar?.querySelector<HTMLElement>("[data-glass-active]");
    if (!bar || !link) { setBox(null); return; }
    const measure = () => {
      const next = { x: link.offsetLeft, y: link.offsetTop, width: link.offsetWidth, height: link.offsetHeight };
      setBox(prev => prev && Object.keys(next).every(key => prev[key as keyof typeof next] === next[key as keyof typeof next]) ? prev : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    bar.querySelectorAll("a").forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [highlighted, hostSt]);
  return <nav ref={nav} className="nav-links" aria-label="Main" data-glass-ready={box ? "" : undefined}
    onPointerLeave={() => setHover(null)}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocus(null); }}>
    {box && <span aria-hidden="true" className="home-nav-glass"
      style={{ width: box.width, height: box.height, transform: `translate3d(${box.x}px,${box.y}px,0)` }} />}
    {items.map(([href, label]) => <Link key={href} href={!home && href.startsWith("#") ? "/" + href : href}
      aria-current={href === location ? href === "#around-city" ? "location" : "page" : undefined}
      data-glass-active={href === highlighted ? "" : undefined}
      onPointerEnter={e => { if (e.pointerType === "mouse") { setFocus(null); setHover(href); } }}
      onFocus={e => {
        const keyboard = e.currentTarget.matches(":focus-visible");
        if (keyboard) setHover(null);
        setFocus(keyboard ? href : null);
      }}
      onClick={() => { if (home && href.startsWith("#")) setLocation(href); }}>
      <span className="home-nav-label">{label}</span>
    </Link>)}
  </nav>;
}

export function Header() {
  const path = usePathname();
  usePageStart(path);
  const active = activeKey(path);
  const home = path === "/";
  const { team } = useAuth();
  const hostSt = useHostStatus();
  const publicHostEntry = /^\/host\/?$/.test(path ?? "") && hostSt === "none";
  // Match the existing phone-only CSS boundary. Staff workspaces and all wider
  // layouts retain their previous chrome and direct Admin inbox tab.
  const [phone, setPhone] = useState(false);
  useLayoutEffect(() => {
    const query = matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const adminCustomerPhone = !!team && phone
    && !/^\/(admin|host-profile|chat)(?:\/|$)/.test(path ?? "")
    && (!/^\/host(?:\/|$)/.test(path ?? "") || publicHostEntry);
  const customerUi = (!team || adminCustomerPhone) && !/^\/(admin|host-profile)(?:\/|$)/.test(path ?? "");
  const workspace = /^\/(admin|host|chat)(?:\/|$)/.test(path ?? "");
  const routeTheme = path?.split("/")[1] || "home";
  const customerTheme = !team || workspace || routeTheme === "profile" || adminCustomerPhone ? routeTheme : undefined;
  const compact = (!team || adminCustomerPhone) && (publicHostEntry || !/^\/(admin|host|host-profile|login|ticket)(?:\/|$)/.test(path ?? ""));
  const adminCompact = adminCustomerPhone && compact;
  // Render the approved desktop navigation from the first paint. Phone CSS hides
  // desktop-only controls until the layout effect resolves the viewport.
  const [desktop, setDesktop] = useState(true);
  useLayoutEffect(() => {
    const query = matchMedia("(min-width: 821px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const glass = home || (desktop && (!/^\/(admin|host|chat)(?:\/|$)/.test(path) || (!team && /^\/host\/?$/.test(path) && hostSt !== "active")));
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <>
      <header data-customer-theme={customerTheme} data-customer-ui={customerUi ? "" : undefined} className={`site-header ${glass && !home ? "mg-desktop-glass" : ""} ${compact ? "mg-compact-header" : ""} ${home ? "home-header" : ""} ${scrolled ? "scrolled" : home ? "on-hero" : ""}`}>
        <div className="wrap nav">
          <Logo animated />
          {glass ? <HomeGlassNav hostSt={hostSt} /> : <nav className="nav-links" aria-label="Main">
            {LINKS.filter((l) => !MORE_KEYS.includes(l.key)).map((l) => (
              <Link prefetch={false} scroll={false} key={l.key} href={l.key === "host" && hostSt === "active" ? HOST_DASHBOARD : l.href} className={active === l.key ? "active" : ""} aria-current={active === l.key ? "page" : undefined} style={{ position: "relative" }}>
                {active === l.key && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <span style={{ position: "relative" }}>{l.key === "host" && hostSt && hostSt !== "none" ? "Host Dashboard" : l.label}</span>
              </Link>
            ))}
            <MoreMenu active={active} />
          </nav>}
          <div className="nav-right">
            {!(path ?? "").startsWith("/admin") && <CityPicker />}
            {glass && <Link prefetch={false} href="/saved/" aria-current={active === "saved" ? "page" : undefined} className="home-plans"><Icon d={I.plans} />My plans</Link>}
            <div className="mg-account-slot"><AccountSlot adminCompact={adminCompact} /></div>
            {glass && !home ? <MoreMenu active={active} icon /> : <MobileMenu hideOnPhone={compact} compact={customerUi && path === "/login/"} headerTrigger />}
          </div>
        </div>
      </header>
      <ProfileNudge />
      <NotificationOptIn />
      {!/^\/(login|ticket)\/?$/.test(path ?? "") && <TabBar active={active} compact={compact} adminCompact={adminCompact} />}
      <InviteClaimer />
    </>
  );
}

export function Footer({ meetupCities = [], copyrightYear }: { meetupCities?: { slug: string; name: string }[]; copyrightYear: number }) {
  const { city, ready } = useApp();
  return <FooterContent city={city} ready={ready} meetupCities={meetupCities} copyrightYear={copyrightYear} />;
}

const FooterContent = memo(function FooterContent({ city, ready, meetupCities, copyrightYear }: {
  city: string; ready: boolean; meetupCities: { slug: string; name: string }[]; copyrightYear: number;
}) {
  const [blogComingSoon, setBlogComingSoon] = useState(false);
  const localMeetupCity = meetupCities.find(item => item.slug === city);
  const selected = ready && city && city !== "all";
  const cityTitle = selected ? localMeetupCity?.name ?? cityName(city) : "City";
  const cityGuide = localMeetupCity ? `/meetups/${localMeetupCity.slug}/` : "/events/";
  const topic = (slug: string, fallback: string) => localMeetupCity ? cityGuide + slug + "/" : fallback;
  const whatsapp = /^91[6-9]\d{9}$/.test(CONFIG.whatsapp) ? whatsappDraftLink("Hi Minglos team, I need help with:", CONFIG.whatsapp) : null;
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <footer className={`site-footer ${footerStyles.footer}`}>
      <div className="wrap">
        <div className={footerStyles.mobileSlogan} aria-hidden="true"><span className={footerStyles.wideSlogan}>See you at the table.</span><span className={footerStyles.phoneSlogan}>From solo to squad.</span></div>
        <div className={footerStyles.linkArea}>
          <div className={`foot-grid ${footerStyles.footLinks}`}>
            <div className={footerStyles.brandPanel}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={footerStyles.desktopMark} src={base + "/images/brand/footer-logo.png"} width={112} height={112} loading="lazy" decoding="async" alt="Minglos" />
              <p>Small IRL plans, made for meeting new people. Across cities, come on your own and leave with new connections.</p>
              <nav className={footerStyles.shortcuts} aria-label="Contact Minglos">
                <a className={footerStyles.whatsappButton} data-footer-primary href={whatsapp ?? base + "/contact/"} {...(whatsapp ? {target:"_blank", rel:"noopener noreferrer"} : {})}>
                  <span className={footerStyles.contactIcon} aria-hidden="true">📲</span> WhatsApp us
                </a>
                <a className={footerStyles.emailButton} href={`mailto:${CONFIG.email}`}>
                  <span className={footerStyles.contactIcon} aria-hidden="true">💌</span> Email us
                </a>
              </nav>
            </div>
            <div className={footerStyles.group}><h2 className="foot-heading">Explore</h2>
              <a href={base + "/"}>Plans</a>
              <a href={base + "/#request-plan"}>Ideas</a>
              <button className={footerStyles.blogLink} type="button" aria-expanded={blogComingSoon} onClick={() => setBlogComingSoon(open => !open)}>Blog</button>
              {blogComingSoon && <span className={footerStyles.blogNotice} role="status">Coming soon</span>}
              <Link prefetch={false} href="/games/">Games</Link>
              <Link prefetch={false} href="/play/">Room games</Link>
              <Link prefetch={false} href={gamePath("mafia")}>Mafia</Link>
              <Link prefetch={false} href="/past/">Past plans</Link>
            </div>
            <div className={footerStyles.group}><h2 className="foot-heading">{cityTitle} guides</h2>
              <Link prefetch={false} href={cityGuide}>Things to do</Link>
              <Link prefetch={false} href="/events/?when=weekend">This weekend</Link>
              <Link prefetch={false} href={topic("make-friends", "/events/?q=meet+people")}>Meet people</Link>
              <Link prefetch={false} href={topic("solo", "/events/?q=introverts")}>For introverts</Link>
              <Link prefetch={false} href="/events/?solo=1">Solo plans</Link>
              <Link prefetch={false} href={topic("strangers", "/events/?q=social")}>Social club</Link>
              <Link prefetch={false} href="/events/?cat=games">Games &amp; quizzes</Link>
              <Link prefetch={false} href="/events/?aud=women">Women-only plans</Link>
            </div>
            <div className={footerStyles.group}><h2 className="foot-heading">Menu</h2>
              <Link prefetch={false} href="/about/">About us</Link>
              <Link prefetch={false} href="/host/">Become an IRL creator</Link>
              <Link prefetch={false} href="/partners/">Cafés &amp; brands</Link>
              <Link prefetch={false} href="/safety/">Safety</Link>
              <a href={CONFIG.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>
            </div>
          </div>
        </div>
        <div className="foot-bottom"><span>© {copyrightYear} Minglos.</span><span className={footerStyles.legal}>
          <Link prefetch={false} href="/privacy/">Privacy</Link>
          <Link prefetch={false} href="/terms/">Terms</Link>
          <Link prefetch={false} href="/refunds/">Refunds</Link>
          <Link prefetch={false} href="/contact/">Business details</Link>
        </span></div>
      </div>
    </footer>
  );
});
