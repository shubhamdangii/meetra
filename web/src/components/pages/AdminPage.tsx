"use client";
import AdminChatReports from "../chat/AdminChatReports";
// Team-only page. The database refuses these calls for anyone who isn't an admin,
// so hiding the page is only a convenience, not the protection.
import { motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { AdminHosts } from "./AdminHosts";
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
import { AdminCities } from "../admin/Cities";
import { useRpc } from "../admin/shared";
import { CONFIG } from "@/lib/config";
import { type MeetEvent, cityName, eventUrl, relDay } from "@/lib/events";



type Tab = "dashboard" | "approvals" | "payments" | "events" | "hosts" | "interest" | "requests" | "door" | "brands" | "team" | "activity" | "cities" | "chat";
const mainTabs: Tab[] = ["dashboard", "approvals", "payments", "events", "hosts", "interest", "requests", "door", "brands", "team", "activity", "cities", "chat"];
const cityTabs: Tab[] = ["requests", "door", "interest", "hosts"];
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

export default function AdminPage() {
  const auth = useAuth();
  const { adminAll, byId, today, toast, ready } = useApp();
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
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const tab = (isMain ? mainTabs : cityTabs).find(t => t === params.get("tab")) ?? (isMain ? "dashboard" : "requests");
  const focusReq = params.get("req") ?? undefined;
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
  }, []);
  const [unread, setUnread] = useState(0);
  // the Approvals tab shows how many requests are really waiting for THIS admin (not the unread bell count)
  const waitingQ = useRpc<{ approvals: { waiting_for_me: number } }>("admin_dashboard", undefined, !!auth.team?.is_super);
  const waiting = waitingQ.data?.approvals?.waiting_for_me ?? 0;
  useEffect(() => { waitingQ.reload(); }, [unread, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  // the open tab is always visible in the tab row (it scrolls sideways on small screens)
  useEffect(() => { document.querySelector(".adm-tabs .pill.on")?.scrollIntoView({ inline: "center", block: "nearest" }); }, [tab]);
  const setTab = useCallback((t: Tab, req?: string) => {
    changeView({ tab: t, req, filter: undefined, from: undefined, to: undefined, event: undefined });
  }, [changeView]);
  function openEvent(id: number) {
    changeView({ tab: "events", event: String(id), req: undefined, filter: undefined, from: undefined, to: undefined });
  }
  function openScope(t: "events" | "requests", scope: DashboardEventScope | DashboardRequestScope) {
    changeView({ tab: t, filter: scope.kind, from: scope.from, to: scope.to, dashCity: scope.city, event: undefined, req: undefined });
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


  return (
    <div className="wrap adm-root" ref={rootRef} style={{ paddingBottom: 60 }}>
      {head}
      <nav className="adm-tabs" aria-label="Admin sections">
        {(isMain ? ([["dashboard", "📊 Dashboard"], ["approvals", "🛂 Approvals"], ["payments", "💳 Payments"], ["events", "🚀 Events"], ["hosts", "🎙️ Hosts"], ["requests", "🎟 Seat requests"], ["door", "📷 Door check-in"], ["interest", "♥ Interest"], ["brands", "🤝 Brand enquiries"], ["team", "👥 Team"], ["activity", "🧾 Activity"], ["cities", "📍 Cities"], ["chat", "💬 Chat reports"]] as [Tab, string][])
          : ([["requests", "🎟 Seat requests"], ["door", "📷 Door check-in"], ["interest", "♥ Interest"], ["hosts", "🎙️ Host applications"]] as [Tab, string][])).map(([k, l]) => (
          <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={`pill ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}{k === "approvals" && waiting > 0 ? <span className="adm-badge in">{waiting}</span> : null}</button>
        ))}
      </nav>

      {tab === "chat" && isMain ? <AdminChatReports /> : tab === "cities" && isMain ? <AdminCities />
        : tab === "dashboard" && isMain ? <AdminDashboard
            rangeParam={params.get("range")}
            city={params.get("dashCity") ?? ""}
            onFilter={(key, value) => changeView({ [key]: value }, true)}
            openEvent={openEvent}
            openEvents={(scope) => openScope("events", scope)}
            openRequests={(scope) => openScope("requests", scope)}
          />
        : tab === "approvals" && isMain ? <AdminApprovals focus={focusReq} goBrands={() => setTab("brands")} />
        : tab === "payments" && isMain ? <AdminPayments goApprovals={(r) => setTab("approvals", r)} />
        : tab === "events" && isMain ? <AdminEvents
            dashboardScope={eventScope}
            clearScope={() => setTab("events")}
            eventId={Number(params.get("event")) || null}
            selectEvent={(id) => changeView({ event: id ? String(id) : undefined }, true)}
            goApprovals={(r) => setTab("approvals", r)}
          />
        : tab === "hosts" ? (isMain ? <AdminHostsDesk goApprovals={(r) => setTab("approvals", r)} /> : <AdminHosts />)
        : tab === "team" && isMain ? <AdminTeamDesk goApprovals={(r) => setTab("approvals", r)} />
        : tab === "activity" && isMain ? <AdminActivity />
        : tab === "brands" && isMain ? <AdminBrands />
        : tab === "door" ? <AdminCheckIn plans={adminAll.filter((e) => mine(e) && e.day >= -1 && e.day <= 1)} /> : tab === "interest" ? <AdminInterest cities={team!.is_super ? null : team!.cities} />
        : <SeatRequests key={requestScope ? "dashboard" : "requests"} dashboardScope={requestScope} clearScope={() => setTab("requests")} cities={team!.is_super ? null : team!.cities} />}
    </div>
  );
}

