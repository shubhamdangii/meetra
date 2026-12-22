"use client";
import { AdminSecurityGate } from "../admin/AdminSecurityGate";
import AdminChatReports from "../chat/AdminChatReports";
// Team-only page. The database refuses these calls for anyone who isn't an admin,
// so hiding the page is only a convenience, not the protection.
import "./admin-premium.css";
import "./admin-responsive.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { AdminHosts, useApplicationCount } from "./AdminHosts";
import { useIsHost } from "../host/useIsHost";
import { AdminHostSupport } from "../host/HostSupport";
import "../host/host-studio.css";
import { AdminCheckIn } from "./AdminTeam";
import { AdminApprovals } from "../admin/Approvals";
import { AdminBell } from "../admin/Bell";
import type { DashboardEventScope } from "../EventLibrary";
import { AdminDashboard } from "../admin/Dashboard";
import { AdminEvents } from "../admin/Events";
import { AdminHostsDesk } from "../admin/Hosts";
import { AdminActivity, AdminTeamDesk } from "../admin/TeamActivity";
import { SeatRequests, type DashboardRequestScope } from "../admin/SeatRequests";
import { AdminInterest } from "../admin/Interest";
import { AdminBrands } from "../admin/Brands";
import { AdminPayments } from "../admin/Payments";
import { AdminMerch } from "../admin/Merch";
import { AdminTrendingGames } from "../admin/TrendingGames";
import { AdminUsers } from "../admin/Users";
import { AdminCities } from "../admin/Cities";
import { useRpc } from "../admin/shared";
import { CityOperations, useCityOperations } from "../admin/CityOperations";
import dynamic from "next/dynamic";
const AdminThemes = dynamic(() => import("../admin/Themes").then(m => m.AdminThemes), {
  loading: () => <p role="status">Loading themes…</p>,
});
import { CONFIG } from "@/lib/config";
import { type MeetEvent, cityName } from "@/lib/events";



type Tab = "dashboard" | "approvals" | "payments" | "events" | "hosts" | "interest" | "requests" | "door" | "brands" | "team" | "activity" | "cities" | "chat" | "host-support" | "users" | "merch" | "trending-games" | "themes";
const mainTabs: Tab[] = ["dashboard", "approvals", "payments", "events", "hosts", "interest", "requests", "door", "brands", "team", "activity", "cities", "chat", "host-support", "users", "merch", "trending-games", "themes"];
const cityTabs: Tab[] = ["dashboard", "requests", "door", "interest", "hosts"];
const cityMobileLabels: Partial<Record<Tab,string>> = {dashboard:"Overview",requests:"Requests",door:"Check-in",interest:"Interest",hosts:"Hosts"};
const labels: Record<Tab, string> = { dashboard: "Dashboard", requests: "Seat requests", events: "Events", approvals: "Approvals", payments: "Payments", hosts: "Hosts", door: "Door check-in", interest: "Interest", brands: "Brand enquiries", team: "Team", activity: "Activity", cities: "Cities", chat: "Chat reports", "host-support": "Host support", users: "User management", merch: "Merchandise", "trending-games": "Trending games", themes: "Themes" };
const primaryTabs: Tab[] = ["dashboard", "events", "requests", "door"];
const operations: Tab[] = ["approvals", "hosts", "host-support"];
const management: Tab[] = ["users", "cities", "team", "chat", "activity"];
const paths: Record<Tab | "more", string> = {
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  requests: "M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z M14 6v12",
  events: "M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18",
  approvals: "M5 3h14v18H5z M8 12l3 3 5-6",
  payments: "M3 5h18v14H3z M3 10h18 M7 15h3",
  hosts: "M8 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-3a6 6 0 0 1 12 0v3 M17 7h5 M19.5 4.5v5",
  door: "M4 3h16v18H4z M8 12l3 3 5-6",
  interest: "M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z",
  brands: "M3 7h18v14H3z M8 7V3h8v4 M3 13h18",
  team: "M8 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-3a6 6 0 0 1 12 0v3 M16 3a4 4 0 0 1 0 8 M17 14a5 5 0 0 1 5 5v2",
  activity: "M3 4h18v16H3z M6 12h3l2-5 3 10 2-5h2",
  cities: "M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13z M12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  chat: "M3 4h18v14H9l-6 4z M7 9h10 M7 13h7",
  "host-support": "M3 4h18v14H9l-6 4z M7 9h10 M7 13h7",
  users: "M8 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-3a6 6 0 0 1 12 0v3 M17 7h5 M17 12h5 M17 17h5",
  merch: "M4 7h16v14H4z M8 7V5a4 4 0 0 1 8 0v2",
  themes: "M12 3a9 9 0 1 0 0 18c3 0 3-3 2-4s0-3 2-3h2c6 0 3-11-6-11ZM7 11h1m2-4h1m4 1h1",
  "trending-games": "M3 17l6-6 4 4 8-9 M15 6h6v6",
  more: "M4 6h16 M4 12h16 M4 18h16",
};
function NavIcon({ tab }: { tab: Tab | "more" }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[tab]} /></svg>;
}
const eventKinds: DashboardEventScope["kind"][] = ["Live events", "Upcoming", "Completed", "Live events without a host"];
const requestKinds: DashboardRequestScope["kind"][] = ["Seat requests", "To review", "Waiting list", "Confirmed seats"];

function readScope<K extends string>(params: URLSearchParams, kinds: readonly K[]) {
  const kind = kinds.find(value => value === params.get("filter"));
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!kind || !date.test(from) || !date.test(to) || from > to) return undefined;
  return { kind, from, to, city: params.get("dashCity") ?? "" };
}

export default function AdminPage() { return <AdminSecurityGate><AdminWorkspace/></AdminSecurityGate>; }

function AdminWorkspace() {
  const auth = useAuth();
  const isHost = useIsHost();
  const { adminAll, toast, ready } = useApp();
  const router = useRouter();
  const [checkingAccess, setCheckingAccess] = useState(false);
  const accessLock = useRef(false);
  async function retryAccess() {
    if (accessLock.current) return;
    accessLock.current = true; setCheckingAccess(true);
    try { await auth.refreshMe(); }
    catch { toast("Couldn’t load access. Check your connection and retry."); }
    finally { accessLock.current = false; setCheckingAccess(false); }
  }
  const retryAccessButton = <button type="button" className="btn btn-white btn-sm" disabled={checkingAccess} onClick={retryAccess}>{checkingAccess ? "Checking…" : "Retry access"}</button>;
  const [search, setSearch] = useState("");
  useEffect(() => {
    const sync = () => setSearch(window.location.search);
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const team = auth.team;
  const isMain = !!team?.is_super;
  const cityOps = useCityOperations(!!team && !isMain);
  const mainApplications = useApplicationCount(!!team && isMain);
  const applications = isMain ? mainApplications : (cityOps.data?.host_applications ?? 0);
  const pendingSeats = !isMain ? cityOps.data?.pending ?? 0 : 0;
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const tab = (isMain ? mainTabs : cityTabs).find(t => t === params.get("tab")) ?? "dashboard";
  const focusReq = params.get("req") ?? undefined;
  const focusedPlan = params.get("plan") ?? undefined;
  const returnEventId=Number(params.get("returnEvent"))||null;
  const fromInbox = params.get("inbox") === "1";
  const reloadCity = cityOps.reload;
  useEffect(() => { if(team && !isMain) void reloadCity(); }, [tab, isMain, !!team, reloadCity]);
  const eventScope = isMain && tab === "events" ? readScope(params, eventKinds) : undefined;
  const requestScope = isMain && tab === "requests" ? readScope(params, requestKinds) : undefined;
  const changeView = useCallback((changes: Record<string, string | undefined>, replace = false) => {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href === window.location.href) return;
    if (replace) window.history.replaceState(window.history.state, "", url);
    else window.history.pushState(null, "", url);
    setSearch(url.search);
    if (changes.tab) { window.scrollTo({ top: 0, behavior: "instant" }); requestAnimationFrame(() => document.querySelector<HTMLElement>(".admin-v2-pagehead h1")?.focus({ preventScroll: true })); }
  }, []);
  const [unread, setUnread] = useState(0);
  // the Approvals tab shows how many requests are really waiting for THIS admin (not the unread bell count)
  const waitingQ = useRpc<{ approvals: { waiting_for_me: number } }>("admin_dashboard", undefined, !!auth.team?.is_super);
  const waiting = waitingQ.data?.approvals?.waiting_for_me ?? 0;
  useEffect(() => { waitingQ.reload(); }, [unread, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const [moreOpen, setMoreOpen] = useState(false);
  const [sectionSearch, setSectionSearch] = useState("");
  useEffect(() => { if (!moreOpen) setSectionSearch(""); }, [moreOpen]);
  const moreRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => { setMoreOpen(false); }, [tab]);
  useEffect(() => {
    if (!moreOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setMoreOpen(false); moreRef.current?.focus(); } };
    const outside = (e: PointerEvent) => { if (!navRef.current?.contains(e.target as Node)) setMoreOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", outside); };
  }, [moreOpen]);
  const setTab = useCallback((t: Tab, req?: string) => {
    setMoreOpen(false);
    setSectionSearch("");
    changeView({ tab: t, req, inbox: undefined, filter: undefined, from: undefined, to: undefined, event: undefined, plan: undefined, create: undefined, unassigned: undefined, returnEvent: undefined });
  }, [changeView]);
  function openEvent(id: number) {
    changeView({ tab: "events", event: String(id), req: undefined, filter: undefined, from: undefined, to: undefined, plan: undefined, returnEvent:undefined });
  }
  function openScope(t: "events" | "requests", scope: DashboardEventScope | DashboardRequestScope) {
    changeView({ tab: t, filter: scope.kind, from: scope.from, to: scope.to, dashCity: scope.city, event: undefined, req: undefined, plan: undefined, returnEvent:undefined });
  }
  const isAdmin = !!team;
  const mine = useCallback((e: MeetEvent) => !!team && (team.is_super || team.cities.includes(e.city)), [team]);

  useEffect(() => { if (auth.enabled && auth.ready && !auth.session) { auth.rememberNext("/admin/" + window.location.search); router.replace("/login/"); } }, [auth, router]);

  // Safety: the admin desk logs you out after 30 minutes without any activity.
  useEffect(() => {
    if (!team) return;
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    const evs = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => { if (Date.now() - last > 30 * 60e3) { void auth.logout().then(() => toast("Logged out after 30 minutes of no activity (admin safety)")).catch(() => toast("Couldn’t log out. Check your connection and retry.")); } }, 30e3);
    return () => { clearInterval(t); evs.forEach((e) => window.removeEventListener(e, bump)); };
  }, [team, auth, toast]);
  // Phones: every table becomes a stack of cards. Each cell gets its column name as a label.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const label = () => root.querySelectorAll("table").forEach((t) => {
      const hs = [...t.querySelectorAll("thead th")].map((th) => th.textContent?.replace(/[↑↓]/g, "").trim() ?? "");
      t.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (td.getAttribute("data-label") !== hs[i]) td.setAttribute("data-label", hs[i] ?? ""); }));
    });
    label();
    const mo = new MutationObserver(label); mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  });
  const openLink = useCallback((link: string) => {
    try { const u = new URL(link, window.location.origin); const t = u.searchParams.get("tab") as Tab | null; if (t) setTab(t, u.searchParams.get("req") ?? undefined); } catch {}
  }, [setTab]);






  const head = (
    <section className="page-hero" style={{ paddingBottom: 0 }}>
      <span className="eyebrow">Team only</span>
      <div className="adm-head"><h1 style={{ fontSize: "clamp(30px,4.5vw,44px)" }}>{team && !team.is_super ? "City" : "Admin"} <span className="serif">desk.</span></h1>
        {team?.is_super && <AdminBell onOpenLink={openLink} onCount={setUnread} />}</div>
      {team && <p className="muted" style={{ marginTop: 6 }}>{team.is_super ? "Main admin · every city · your changes go live at once" : `Sub-admin · ${team.cities.map(cityName).join(", ")}`}</p>}
    </section>
  );
  if (!auth.enabled) return <div className="wrap">{head}<div className="setup-note">Login isn&apos;t switched on, so there&apos;s nothing to show.</div></div>;
  if (!auth.ready || !ready) return <div className="wrap">{head}<div className="skeleton" style={{ marginTop: 20 }} /></div>;
  if (auth.session && !auth.me) return <div className="wrap">{head}<div className="setup-note" role="alert"><p>Couldn’t load your admin access.</p>{retryAccessButton}</div></div>;
  if (!isAdmin) return <div className="wrap">{head}<div className="setup-note" style={{ marginTop: 20 }}>This page is for the {CONFIG.brand} team only. {auth.session && retryAccessButton}</div></div>;


  const title = !isMain && tab === "dashboard" ? "Overview" : tab === "hosts" && !isMain ? "Host applications" : labels[tab];
  const groups: [string, Tab[]][] = [
    ["Operations", operations], ["Finance", ["payments"]],
    ["Growth", ["interest", "brands", "merch", "trending-games", "themes"]],
    ["Management", management],
  ];
  const term = sectionSearch.trim().toLowerCase();
  const matches = groups.flatMap(([heading, tabs]) => {
    const shown = tabs.filter(key => (heading+" "+labels[key]+" "+key).toLowerCase().includes(term));
    return shown.length ? [{heading,shown}] : [];
  });
  const navButton = (k: Tab) => {
    const label = !isMain && k === "dashboard" ? "Overview" : k === "hosts" && !isMain ? "Host applications" : labels[k];
    return <button key={k} type="button" aria-current={tab === k ? "page" : undefined} aria-label={k === "hosts" && applications ? `${label}, ${applications} new applications` : k === "approvals" && waiting > 0 ? `${label}, ${waiting} waiting` : k === "requests" && pendingSeats > 0 ? `${label}, ${pendingSeats} pending` : label} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
      <NavIcon tab={k} /><span className={!isMain ? "admin-v2-city-label" : "admin-v2-main-label"}>{k === "door" && isMain ? "Check-in" : label}</span>{!isMain && <span className="admin-v2-city-mobile-label" aria-hidden="true">{cityMobileLabels[k] ?? label}</span>}{isMain && <span className="admin-v2-main-mobile-label" aria-hidden="true">{k === "requests" ? "Requests" : k === "door" ? "Check-in" : label}</span>}{k === "hosts" && applications > 0 && <b className="admin-v2-count">{applications > 99 ? "99+" : applications}</b>}{k === "requests" && pendingSeats > 0 && <b className="admin-v2-count" aria-label={pendingSeats + " pending"}>{pendingSeats > 99 ? "99+" : pendingSeats}</b>}{k === "approvals" && waiting > 0 && <b className="admin-v2-count" aria-label={waiting + " waiting"}>{waiting > 99 ? "99+" : waiting}</b>}
    </button>;
  };

  return (
    <div className={"adm-root admin-v2 admin-v6"+(!isMain?" admin-v2-city":"")} ref={rootRef}>
      <header className="admin-v2-header">
        <Link href="/" className="admin-v2-brand" aria-label="Minglos home">{CONFIG.brand}<small>Admin workspace</small></Link>
        <div className="admin-v2-account">
          <span className="admin-v2-role">{isMain ? "Main admin" : "City admin"}</span>
          <button className="admin-security-header" onClick={()=>window.dispatchEvent(new Event("admin-security-verify"))} aria-label="Admin security">Security</button>
          {isMain && <AdminBell onOpenLink={openLink} onCount={setUnread} />}
          <Link href="/profile/" className="admin-v2-profile" aria-label="My profile">{(auth.me?.display_name || "A").slice(0, 1).toUpperCase()}</Link>
        </div>
      </header>
      <nav className="admin-v2-nav" aria-label="Admin sections" ref={navRef}>
        <div className="admin-v2-primary">
          <p className="admin-v2-nav-label">Workspace</p>
          {(isMain ? primaryTabs : cityTabs).map(navButton)}
          {isMain && <button ref={moreRef} type="button" className={`admin-v2-more ${!primaryTabs.includes(tab) ? "on" : ""}`} aria-expanded={moreOpen} aria-controls="admin-extra-sections" onClick={() => setMoreOpen(v => !v)}><NavIcon tab="more" /><span>More</span></button>}
        </div>
        {isMain && <div id="admin-extra-sections" className={`admin-v2-extra ${moreOpen ? "expanded" : ""}`}>
          <input className="admin-section-search" type="search" placeholder="Find more tools" aria-label="Find more admin tools"
            value={sectionSearch} onChange={e => setSectionSearch(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && matches.length === 1 && matches[0].shown.length === 1) setTab(matches[0].shown[0]); }} />
          {!matches.length && <p role="status">No tools found. Try a different name.</p>}
          {matches.map(({heading,shown})=><div className="admin-tool-group" key={heading}>
            <p className="admin-v2-nav-label">{heading}</p>
            {shown.map(navButton)}
          </div>)}
        </div>}
        <Link className="admin-v2-exit" href="/events/">← Back to Minglos</Link>
      </nav>
      <section className="admin-v2-content">
        {isMain && focusedPlan && ["payments","requests"].includes(tab) && <div className="adm-note"><b>{adminAll.find(e=>e.id===focusedPlan)?.title ?? focusedPlan}</b> · Event workspace <button type="button" className="btn btn-white btn-sm" onClick={()=>{const id=returnEventId || Number(focusedPlan.match(/^x(\d+)/)?.[1]);if(id)openEvent(id);else setTab("events");}}>← Back to event</button> <button type="button" className="adm-link" onClick={()=>setTab(tab)}>View all</button></div>}
        <div className="admin-v2-pagehead">
          <p className="admin-v2-kicker">{isMain ? "Admin desk." : "City desk."}</p>
          <h1 tabIndex={-1}>{title}</h1>
          <p className="admin-v2-description">{isMain ? (tab === "dashboard" ? "Manage your events, members and operations in one place." : "Main admin · All cities") : team!.cities.map(cityName).join(", ")}</p>
          {isHost && <Link className="admin-host-switch btn btn-white btn-sm" href="/host/">Switch to Host desk →</Link>}
        </div>
        {isMain && tab === "dashboard" && <section className="admin-v6-start" aria-label="Event operations">
          <div className="admin-v6-welcome"><div><h2>Let’s bring people together.</h2><p>Create an event, assign a host and manage bookings from here.</p></div><button type="button" className="admin-v6-create" onClick={()=>changeView({tab:"events",create:"1",unassigned:undefined,event:undefined,plan:undefined,filter:undefined,from:undefined,to:undefined,req:undefined})}>＋ Create event</button></div>
          <div className="admin-v6-actions">
            {([{key:"events",title:"Assign hosts",sub:"Upcoming events without a host"},{key:"requests",title:"Seat approvals",sub:"Review pending bookings"},{key:"payments",title:"Track payments",sub:"Payment and refund status"}] as const).map(item=><button type="button" key={item.key} onClick={()=>item.key==="events"?changeView({tab:"events",unassigned:"1",create:undefined,event:undefined,plan:undefined,filter:undefined,from:undefined,to:undefined,req:undefined}):setTab(item.key)}><span className="admin-v6-action-icon"><NavIcon tab={item.key==="events"?"hosts":item.key}/></span><span><b>{item.title}</b><small>{item.sub}</small></span><span aria-hidden="true">›</span></button>)}
          </div>
        </section>}
      {tab === "themes" && isMain ? <AdminThemes /> : tab === "trending-games" && isMain ? <AdminTrendingGames /> : tab === "merch" && isMain ? <AdminMerch /> : tab === "users" && isMain ? <AdminUsers key={String(fromInbox)} todayFirst={fromInbox} openHosts={() => setTab("hosts")} openTeam={() => setTab("team")} /> : tab === "host-support" && isMain ? <AdminHostSupport /> : tab === "chat" && isMain ? <AdminChatReports /> : tab === "cities" && isMain ? <AdminCities />
        : tab === "dashboard" && isMain ? <AdminDashboard
            quickAction={(target) => setTab(target)}
            rangeParam={params.get("range")}
            city={params.get("dashCity") ?? ""}
            onFilter={(key, value) => changeView({ [key]: value }, true)}
            openEvent={openEvent}
            openEvents={(scope) => openScope("events", scope)}
            openRequests={(scope) => openScope("requests", scope)}
          />
        : tab === "dashboard" && !isMain ? <CityOperations all={cityOps} cities={team!.cities} navigate={setTab}/>
        : tab === "approvals" && isMain ? <AdminApprovals key={String(fromInbox)} waitingForMe={fromInbox} focus={focusReq} goBrands={() => setTab("brands")} />
        : tab === "payments" && isMain ? <AdminPayments key={focusedPlan ?? "all"} initialEvent={focusedPlan} goApprovals={(r) => setTab("approvals", r)} />
        : tab === "events" && isMain ? <AdminEvents
            createRequested={params.get("create")==="1"}
            unassignedRequested={params.get("unassigned")==="1"}
            consumeShortcut={()=>changeView({create:undefined,unassigned:undefined},true)}
            dashboardScope={eventScope}
            clearScope={() => setTab("events")}
            eventId={Number(params.get("event")) || null}
            selectEvent={(id) => changeView({ event: id ? String(id) : undefined }, true)}
            goApprovals={(r) => setTab("approvals", r)}
            goRequests={(ref,id) => changeView({tab:"requests",plan:ref,returnEvent:String(id),event:undefined,filter:undefined,from:undefined,to:undefined,req:undefined})}
            goPayments={(ref,id) => changeView({tab:"payments",plan:ref,returnEvent:String(id),event:undefined,filter:undefined,from:undefined,to:undefined,req:undefined})}
          />
        : tab === "hosts" ? (isMain ? <AdminHostsDesk key={String(fromInbox)} showApplications={fromInbox} applications={applications} goApprovals={(r) => setTab("approvals", r)} /> : <AdminHosts key={String(fromInbox)} pendingOnly={fromInbox} />)
        : tab === "team" && isMain ? <AdminTeamDesk goApprovals={(r) => setTab("approvals", r)} />
        : tab === "activity" && isMain ? <AdminActivity />
        : tab === "brands" && isMain ? <AdminBrands />
        : tab === "door" ? <AdminCheckIn plans={adminAll.filter((e) => mine(e) && e.day >= -1 && e.day <= 1)} /> : tab === "interest" ? <AdminInterest cities={team!.is_super ? null : team!.cities} />
        : <SeatRequests key={focusedPlan ?? (requestScope ? "dashboard" : "requests")} initialEvent={focusedPlan} dashboardScope={requestScope} onCapacity={isMain ? ref => { const id=Number(ref.match(/^x(\d+)/)?.[1]); if(id)openEvent(id); else setTab("events"); } : undefined} clearScope={() => setTab("requests")} cities={team!.is_super ? null : team!.cities} />}
      </section>
    </div>
  );
}


