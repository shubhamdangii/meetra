"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNotifications, usePushToggle, type Note } from "../Notifications";
import { safeReturnPath } from "@/lib/profile-validation";
import { fmtDT } from "./shared";

export function AdminBell({ onOpenLink, onCount }: { onOpenLink: (link: string) => void; onCount?: (n: number) => void }) {
  const notes = useNotifications(), push = usePushToggle();
  const [open, setOpen] = useState(false);
  useEffect(() => { onCount?.(notes.unread); }, [notes.unread, onCount]);
  const openOne = async (note: Note) => { if (!note.read_at) await notes.markRead([note.id]); setOpen(false); onOpenLink(safeReturnPath(note.link?.replace(/^\/meetra(?=\/)/, ""), "/admin/")); };
  return <div className="adm-bell-wrap">
    <motion.button type="button" className="adm-bell" aria-label={`Notifications${notes.unread ? `, ${notes.unread} unread` : ""}`} onClick={() => setOpen(v => !v)}>
      🔔{notes.unread > 0 && <span className="adm-badge">{notes.unread > 9 ? "9+" : notes.unread}</span>}
    </motion.button>
    <AnimatePresence>{open && <motion.div className="adm-bell-pop" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <div className="adm-bell-head"><b>Notifications</b><span style={{ display: "flex", gap: 12 }}>{notes.unread > 0 && <button className="linkish" onClick={() => notes.markRead(null)}>Mark all read</button>}{notes.list.length > 0 && <button className="linkish" onClick={() => { if (window.confirm("Clear all your notifications?")) void notes.clearAll(); }}>Clear</button>}</span></div>
      {notes.error && <p role="alert">{notes.error} <button onClick={() => notes.reload()}>Retry</button></p>}
      {(push.state === "off" || push.state === "error") && <button className="btn btn-sun btn-sm btn-block" disabled={push.busy} onClick={() => push.enable()}>📲 Turn on phone alerts</button>}
      {push.state === "on" && <p className="muted">Phone alerts are on for this device.</p>}
      {push.state === "denied" && <p className="muted">Allow notifications for this site in browser settings.</p>}
      {push.message && <p role="status">{push.message}</p>}
      {push.state === "install" && <p className="muted">Open Minglos in Safari, add it to your Home Screen, then enable alerts inside the app.</p>}
      {push.state === "unsupported" && <p className="muted">This browser does not support phone alerts. On iPhone, try opening Minglos from the Home Screen.</p>}
      <ul>{notes.list.length ? notes.list.map(n => <li key={n.id} className={n.read_at ? "" : "new"}><button type="button" onClick={() => openOne(n)}><b>{n.title}</b><span>{n.body}</span><small>{fmtDT(n.created_at)}</small></button></li>) : <li className="muted" style={{ padding: 10 }}>No notifications yet.</li>}</ul>
    </motion.div>}</AnimatePresence>
  </div>;
}
