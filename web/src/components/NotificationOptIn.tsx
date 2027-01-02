"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { NotificationPermissionRecovery, rememberNotificationChoice, usePushToggle } from "./Notifications";
import { lockScroll } from "@/lib/scrollLock";

export function NotificationOptIn() {
  const path=usePathname();
  const auth = useAuth();
  const push = usePushToggle();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const checked = useRef("");
  const dialog = useRef<HTMLElement>(null);
  const uid = auth.me?.id;
  const active = useRef(uid); active.current = uid;

  useEffect(() => {
    if (!open) return;
    const unlock = lockScroll();
    const previous = document.activeElement;
    const timer = setTimeout(() => dialog.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closePrompt(); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); clearTimeout(timer); unlock(); if (previous instanceof HTMLElement) previous.focus(); };
  }, [open]);

  useEffect(() => {
    setOpen(false); setMessage(""); setBusy(false);
    checked.current = "";
  }, [uid]);

  useEffect(() => {
    if (/^\/(event|admin|host|login|profile)(\/|$)/.test(path)) {setOpen(false);return;}
    if (!uid || !auth.session || push.busy || checked.current === uid) return;
    if (push.state === "denied") { checked.current = uid; rememberNotificationChoice(uid); return; }
    if (push.state !== "off") return;
    // Permission is per browser/device. A decision on another device must not suppress this one.
    try { if (localStorage.getItem(`minglos-notify-dismissed:${uid}`) === "1") return; } catch {}
    checked.current = uid;
    setOpen(true);
  }, [path,uid, auth.session, push.state, push.busy]);

  useEffect(() => {
    if (open && dialog.current && !dialog.current.contains(document.activeElement)) dialog.current.focus();
  }, [open, push.state]);

  const closePrompt = () => {
    setOpen(false); setMessage(""); setBusy(false);
    if (uid) rememberNotificationChoice(uid);
  };

  const enable = async () => {
    if (busy || push.busy) return;
    setBusy(true); setMessage("");
    const who = uid;
    const ok = await push.enable();
    if (active.current !== who) return;
    setBusy(false);
    if (ok) { closePrompt(); return; }
    setMessage("Notifications are still off. Try again here or go to Profile → Device notifications.");
  };

  return <AnimatePresence>
    {open && <motion.div className="notify-opt-bg" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closePrompt}>
      <motion.section className="notify-opt" ref={dialog} tabIndex={-1} onKeyDown={e => { if (e.key !== "Tab") return; const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"); if (!buttons?.length) return; const first=buttons[0], last=buttons[buttons.length-1]; if (e.shiftKey && (document.activeElement===first || document.activeElement===dialog.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement===last) { e.preventDefault(); first.focus(); } }} role="dialog" aria-modal="true" aria-labelledby="notify-opt-title" onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 20, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ duration: .2 }}>
        <button type="button" className="notify-opt-x" aria-label="Close" onClick={closePrompt}>×</button>

        <h2 id="notify-opt-title">Get meetup alerts?</h2>
        <details className="notes-help"><summary aria-label="About meetup alerts">i</summary><p>Receive seat confirmations, reminders and important changes on this device.</p></details>
        {push.state === "denied" ? <NotificationPermissionRecovery busy={push.busy} refresh={push.refresh} /> : <>
          {message && <p className="notify-opt-error" role="status">{push.message || message}</p>}
          <button type="button" className="btn btn-ink btn-block" disabled={busy || push.busy} onClick={enable}>{busy ? "Setting things up…" : "Enable notifications"}</button>
        </>}
        <button type="button" className="notify-opt-later" onClick={closePrompt}>Not now</button>
      </motion.section>
    </motion.div>}
  </AnimatePresence>;
}
