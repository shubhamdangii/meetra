"use client";
// Pages whose content comes from ?id= (an event, a host, a game) are one static file for every id, so their tab title
// and Google data are set here once the content is known. Google reads them after running the page.
// The description is NOT changed here: editing Next's own <meta> makes Next add a second one (see page.tsx for it).
import { useEffect } from "react";
import { jsonLd } from "./seo";

export function useSeoHead(o: { title: string; data?: unknown; canonical?: string } | null) {
  const key = o ? JSON.stringify(o) : "";
  useEffect(() => {
    if (!o) return;
    const here = location.pathname + location.search;
    let nextTitle = document.title;   // the latest title Next itself wrote, shown again when this page closes
    // Next writes the static page title ("Meetup · minglos") after our first render, at no fixed time:
    // put ours back whenever the head changes, until the visitor moves to another page
    const watch = new MutationObserver(() => apply());
    const apply = () => {
      if (location.pathname + location.search !== here) { watch.disconnect(); return; }
      if (document.title !== o.title) { nextTitle = document.title; document.title = o.title; }
    };
    apply();
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    let canonical: HTMLLinkElement | null = null;
    if (o.canonical && !document.head.querySelector('link[rel="canonical"]')) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      canonical.href = o.canonical;
      document.head.appendChild(canonical);
    }
    let s: HTMLScriptElement | null = null;
    if (o.data) {
      s = document.createElement("script"); s.type = "application/ld+json"; s.text = jsonLd(o.data);
      document.head.appendChild(s);
    }
    return () => {
      watch.disconnect(); s?.remove(); canonical?.remove();
      if (document.title === o.title) document.title = nextTitle;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
