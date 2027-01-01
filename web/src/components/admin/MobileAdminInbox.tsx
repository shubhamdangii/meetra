"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { lockScroll } from "@/lib/scrollLock";
import { useRpc } from "./shared";
import { useNotifications } from "../Notifications";
import styles from "./MobileAdminInbox.module.css";

type Queue = { count: number; oldest_at: string | null };
type Inbox = { unlocked: boolean; seats: Queue; hosts: Queue; approvals?: Queue; members?: Queue };
function isQueue(value: unknown): value is Queue {
  if (!value || typeof value !== "object") return false;
  const q = value as Partial<Queue>;
  return typeof q.count === "number" && Number.isFinite(q.count) && q.count >= 0 && (q.oldest_at === null || typeof q.oldest_at === "string");
}
const routes = [
  ["seats", "Seat requests", "/admin/?tab=requests", "M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v2m0 2v2m0 2v2"],
  ["hosts", "Host applications", "/admin/?tab=hosts&inbox=1", "M9 6a3 3 0 1 1 6 0v5a3 3 0 1 1-6 0zm-3 5v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6"],
  ["approvals", "Approvals", "/admin/?tab=approvals&inbox=1", "M5 4h14v16H5zM8 12l3 3 5-6"],
  ["members", "New members today", "/admin/?tab=users&inbox=1", "M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM5 20a7 7 0 0 1 14 0"],
] as const;

function waitingSince(when: string | null | undefined) {
  if (!when) return "Ready to review";
  const hours = Math.floor((Date.now() - Date.parse(when)) / 3_600_000);
  if (!Number.isFinite(hours)) return "Ready to review";
  if (hours < 1) return "Oldest waiting less than an hour";
  const days = Math.floor(hours / 24);
  return days ? `Oldest waiting ${days} ${days === 1 ? "day" : "days"}` : `Oldest waiting ${hours} ${hours === 1 ? "hour" : "hours"}`;
}

export function MobileAdminInbox({ main, icon, controlledOpen, onControlledClose, returnFocusRef }: { main: boolean; icon: React.ReactNode; controlledOpen?: boolean; onControlledClose?: () => void; returnFocusRef?: RefObject<HTMLButtonElement | null> }) {
  const [mobile, setMobile] = useState(false);
  const [localOpen, setLocalOpen] = useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : localOpen;
  const { data, error, loading, reload } = useRpc<Inbox>("admin_mobile_inbox", undefined, mobile);
  const { list, setHostAlertTarget } = useNotifications();
  const unreadApplication = list.find(note => note.kind === "team_host_application" && !note.read_at);
  const applicationAlertId = unreadApplication?.id;
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLAnchorElement>(null);
  // RPC payloads can be incomplete during a schema rollout or transient server issue.
  // Do not fabricate zero counts or crash the admin workspace.
  const malformed = !!data && (typeof data.unlocked !== "boolean" || !isQueue(data.seats) || !isQueue(data.hosts) || (main && !isQueue(data.approvals) && data.unlocked === true));
  const count = data && !malformed && data.unlocked ? data.seats.count + data.hosts.count + (main && isQueue(data.approvals) ? data.approvals.count : 0) : null;

  useEffect(() => {
    const media = matchMedia("(max-width: 820px)");
    const update = () => {
      setMobile(media.matches);
      if (!media.matches) setLocalOpen(false);
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!mobile) return;
    const refresh = () => { if (!document.hidden) void reload(); };
    const events = ["focus", "city-operations-changed", "host-applications-changed", "admin-security-recheck"];
    const timer = window.setInterval(refresh, 30_000);
    for (const event of events) window.addEventListener(event, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [mobile, reload]);

  useEffect(() => {
    if (mobile && applicationAlertId && !document.hidden) void reload();
  }, [mobile, applicationAlertId, reload]);

  useEffect(() => {
    const panel = dialog.current;
    if (!open || !panel) return;
    panel.showModal();
    closeButton.current?.focus({ preventScroll: true });
    const restoreScroll = lockScroll();
    return () => {
      panel.close();
      restoreScroll();
    };
  }, [open]);

  // A controlled customer-phone menu opens exactly the same scoped inbox.
  useEffect(() => { if (controlled && open && mobile) void reload(); }, [controlled, open, mobile, reload]);

  function close() {
    if (controlled) onControlledClose?.();
    else setLocalOpen(false);
    requestAnimationFrame(() => (returnFocusRef?.current ?? trigger.current)?.focus({ preventScroll: true }));
  }

  function openAdminPage(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (event.currentTarget.pathname === location.pathname) {
      event.preventDefault();
      location.assign(event.currentTarget.href);
    } else {
      close();
    }
  }

  const verificationNeeded = data?.unlocked === false;
  const accessDenied = error?.includes("Admin access required");
  return <>
    {!controlled && <Link href="/admin/" prefetch={false} ref={trigger} className={open ? "active" : undefined}
      aria-label={count ? `Account, ${count} items to review` : applicationAlertId ? "Account, new host application alert" : "Account"}
      aria-haspopup="dialog" aria-expanded={open} onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setLocalOpen(true);
        void reload();
      }}>
      <span>{icon}</span><b>Account</b>
      {!!(count || applicationAlertId) && <i className={styles.badge} aria-hidden="true">{count ? (count > 99 ? "99+" : count) : "•"}</i>}
    </Link>}
    {open && createPortal(<dialog ref={dialog} className={styles.sheet} aria-labelledby="mobile-admin-inbox-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
      }}>
      <div className={styles.handle} aria-hidden="true" />
      <div className={styles.head}><h2 id="mobile-admin-inbox-title">Admin inbox</h2>
        <button ref={closeButton} className={styles.close} aria-label="Close admin inbox" onClick={close}>×</button>
      </div>
      <p className={styles.scope}>{main ? "All cities" : "Assigned cities"}</p>
      <div ref={setHostAlertTarget} />
      {verificationNeeded && <p className={styles.notice} role="status">
        <Link href="/admin/" prefetch={false} onClick={openAdminPage}>Unlock the Admin desk</Link> to review requests and member details.
      </p>}
      {accessDenied && <p className={styles.notice} role="status">Admin counts are unavailable for this account.</p>}
      {!data && !error && loading && <p className={styles.notice} role="status">Loading live counts…</p>}
      {(error || malformed) && !accessDenied && <div className={styles.notice} role="status">Couldn’t load counts. <button type="button" onClick={() => void reload()}>Retry</button></div>}
      <p className={styles.label}>Needs your attention</p>
      <div className={styles.rows}>{routes.slice(0, main ? 3 : 2).map(([key, label, href, path]) =>
        <InboxRow key={key} label={label} href={href} path={path} queue={isQueue(data?.[key]) ? data![key] : undefined} onClick={openAdminPage} />)}
      </div>
      {main && <><p className={styles.label}>Activity</p><div className={styles.rows}>
        <InboxRow label={routes[3][1]} href={routes[3][2]} path={routes[3][3]} queue={isQueue(data?.members) ? data!.members : undefined} onClick={openAdminPage} activity />
      </div></>}
      <div className={styles.footer}><Link href="/profile/" prefetch={false} onClick={close}>My profile</Link>
        <Link href="/admin/" prefetch={false} onClick={openAdminPage}>Full admin desk</Link></div>
    </dialog>, document.body)}
  </>;
}

function InboxRow({ label, href, path, queue, onClick, activity = false }: {
  label: string; href: string; path: string; queue?: Queue; onClick: (event: MouseEvent<HTMLAnchorElement>) => void; activity?: boolean;
}) {
  const detail = activity ? "Sign-ups since midnight IST" : !queue ? "Open queue" : queue.count === 0 ? "Nothing waiting" : waitingSince(queue.oldest_at);
  return <Link href={href} prefetch={false} onClick={onClick} className={styles.row}>
    <span className={styles.tile} aria-hidden="true"><svg viewBox="0 0 24 24"><path d={path} /></svg></span>
    <span><strong>{label}</strong><small>{detail}</small></span>
    {queue && <span className={activity ? styles.quiet : styles.count}>{queue.count}</span>}
    <span className={styles.chevron} aria-hidden="true" />
  </Link>;
}

