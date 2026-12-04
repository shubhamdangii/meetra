"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { usePushToggle } from "./Notifications";
import { lockScroll } from "@/lib/scrollLock";

export function NotificationOptIn() {
  const auth = useAuth();
  const push = usePushToggle();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const checked = useRef("");
  const uid = auth.me?.id;

  useEffect(() => {
    if (!open) return;
    const unlock = lockScroll();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closePrompt(); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); unlock(); };
  }, [open]);

  useEffect(() => {
    if (!uid || !auth.client || checked.current === uid) return;
    checked.current = uid;
    let live = true;
    (async () => {
      const pushState = await push.refresh();
      if (pushState === "unsupported" || pushState === "denied") return;
      const { data, error } = await auth.client!.rpc("member_notification_prompt_dismissed");
      if (!live || error || data || pushState === "on") return;
      setOpen(true);
    })();
    return () => { live = false; };
  }, [uid, auth.client, push.refresh, push.state]);

  const closePrompt = async () => {
    if (auth.client) await auth.client.rpc("dismiss_member_notification_prompt");
    setOpen(false);
  };
  const enable = async () => {
    setBusy(true); setMessage("");
    const ok = await push.enable();
    setBusy(false);
    if (ok) { await closePrompt(); return; }
    setMessage("Notification access is blocked or unavailable on this browser. You can change site permissions in your browser settings.");
  };

  return <AnimatePresence>
    {open && <motion.div className="notify-opt-bg" role="presentation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closePrompt}>
      <motion.section className="notify-opt" role="dialog" aria-modal="true" aria-labelledby="notify-opt-title" onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 20, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ duration: .2 }}>
        <button type="button" className="notify-opt-x" aria-label="Close" onClick={closePrompt}>×</button>
        <span className="notify-opt-mark" aria-hidden="true">✳</span>
        <span className="eyebrow">A little Minglos nudge</span>
        <h2 id="notify-opt-title">Good plans shouldn’t get lost.</h2>
        <p>Get useful updates about your seats, plans and people joining you. You can switch alerts off anytime in Profile Settings.</p>
        {message && <p className="notify-opt-error" role="status">{message}</p>}
        <button type="button" className="btn btn-ink btn-block" disabled={busy} onClick={enable}>{busy ? "Setting things up…" : "Enable notifications"}</button>
        <button type="button" className="notify-opt-later" onClick={closePrompt}>Maybe later</button>
      </motion.section>
    </motion.div>}
  </AnimatePresence>;
}
