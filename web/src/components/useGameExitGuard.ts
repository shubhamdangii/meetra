"use client";

import { useEffect, useRef } from "react";
import { useApp } from "./AppProvider";

const marker = "minglosGameExit";

export function useGameExitGuard(active: boolean, online = false) {
  const { confirm } = useApp();
  const arm = useRef<(() => void) | null>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    const url = location.href;
    let mounted = true;
    let pending = false;
    let replaying = false;
    let departing = false;
    let armed = history.state?.[marker] === url;

    // The duplicate entry keeps the game mounted when the browser goes back.
    function pushGuard() {
      history.pushState({ ...history.state, [marker]: url }, "", url);
      armed = true;
    }

    arm.current = () => {
      if (!armed && location.href === url) pushGuard();
    };

    async function ask(leave: () => void) {
      if (pending) return;
      pending = true;
      try {
        const confirmed = await confirm({
          title: "Are you sure you want to exit?",
          cancel: "Keep playing",
          ok: "Continue to exit",
          danger: true,
        });
        if (!confirmed || !mounted || location.href !== url) return;
        const exit = await confirm({
          title: "Exit this game now?",
          body: online ? "You can rejoin from Your rooms." : "You can resume this round in the same tab.",
          cancel: "Keep playing",
          ok: "Exit game",
          danger: true,
        });
        if (exit && mounted && location.href === url) leave();
      } finally {
        pending = false;
      }
    }

    function back(event: PopStateEvent) {
      if (departing || location.href !== url) return;
      if (event.state?.[marker] === url) {
        armed = true;
        return;
      }
      if (!armed) return;
      if (!activeRef.current) {
        armed = false;
        history.back();
        return;
      }
      pushGuard();
      void ask(() => {
        departing = true;
        history.go(-2);
      });
    }

    function click(event: MouseEvent) {
      if (!activeRef.current || replaying || event.defaultPrevented || event.button !== 0 ||
          event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const destination = new URL(link.href);
      if (!["http:", "https:"].includes(destination.protocol) ||
          (destination.origin === location.origin && destination.pathname === location.pathname &&
           destination.search === location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      void ask(() => {
        // Let the original link run its normal Next.js navigation and handlers.
        replaying = true;
        link.click();
        replaying = false;
      });
    }

    window.addEventListener("popstate", back, true);
    document.addEventListener("click", click, true);
    return () => {
      mounted = false;
      arm.current = null;
      window.removeEventListener("popstate", back, true);
      document.removeEventListener("click", click, true);
    };
  }, [confirm, online]);

  useEffect(() => {
    activeRef.current = active;
    if (active) arm.current?.();
  }, [active]);
}
