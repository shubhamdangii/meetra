"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { usePushToggle } from "./Notifications";
import { lockScroll } from "@/lib/scrollLock";
import tone from "./PopupTone.module.css";

export function NotificationOptIn() {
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
    if (!uid || !auth.client) { checked.current = ""; return; }
    let live = true;
    (async () => {
      try {
        let dismissed = false; try { dismissed = localStorage.getItem(`minglos-notify-dismissed:${uid}`) === "1"; } catch {}
        if (dismissed || checked.current === uid) return;
        const pushState = await push.refresh();
        if (!live || pushState === "unsupported" || pushState === "install" || pushState === "denied" || pushState === "error" || pushState === "on") return;
        const { data, error } = await auth.client!.rpc("member_notification_prompt_dismissed");
        if (!live || error) return;
        checked.current = uid;
        if (!data) setOpen(true);
      } catch { /* leave profile controls available if preferences cannot load */ }
    })();
    return () => { live = false; };
  }, [uid, auth.client, push.refresh]);

  const closePrompt = async () => {
    setOpen(false); setMessage(""); setBusy(false);
    if (!uid) return;
    try { localStorage.setItem(`minglos-notify-dismissed:${uid}`, "1"); } catch {}
    try { await auth.client?.rpc("dismiss_member_notification_prompt"); } catch { /* local dismissal still applies */ }
  };

  const enable = async () => {
    if (busy || push.busy) return;
    setBusy(true); setMessage("");
    const who = uid;
    const ok = await push.enable();
    if (active.current !== who) return;
    setBusy(false);
    if (ok) { await closePrompt(); return; }
    setMessage("Couldn’t enable alerts. If you blocked permission, allow notifications in browser settings. Otherwise check your connection and try again.");
  };

  return <AnimatePresence>
    {open && <motion.div className="notify-opt-bg" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closePrompt}>
      <motion.section className={`notify-opt ${tone.green} ${tone.surface}`} ref={dialog} tabIndex={-1} onKeyDown={e => { if (e.key !== "Tab") return; const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"); if (!buttons?.length) return; const first=buttons[0], last=buttons[buttons.length-1]; if (e.shiftKey && (document.activeElement===first || document.activeElement===dialog.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement===last) { e.preventDefault(); first.focus(); } }} role="dialog" aria-modal="true" aria-labelledby="notify-opt-title" onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 20, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ duration: .2 }}>
        <button type="button" className="notify-opt-x" aria-label="Close" onClick={closePrompt}>×</button>
        <span className="notify-opt-mark" aria-hidden="true">✳</span>
        <span className="eyebrow">A little Minglos nudge</span>
        <h2 id="notify-opt-title">Good plans shouldn’t get lost.</h2>
        <p>Get useful updates about your seats, plans and people joining you. You can switch alerts off anytime in Profile Settings.</p>
        {message && <p className="notify-opt-error" role="status">{push.message || message}</p>}
        <button type="button" className="btn btn-ink btn-block" disabled={busy || push.busy} onClick={enable}>{busy ? "Setting things up…" : "Enable notifications"}</button>
        <button type="button" className="notify-opt-later" onClick={closePrompt}>Maybe later</button>
      </motion.section>
    </motion.div>}
  </AnimatePresence>;
}
