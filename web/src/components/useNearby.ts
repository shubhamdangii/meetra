import { useEffect, useRef, useState } from "react";

// Mount costly controls only when their reserved space approaches the viewport.
export function useNearby<T extends HTMLElement>(margin: number) {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || !("IntersectionObserver" in window)) { setNear(true); return; }
    const watcher = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        watcher.disconnect();
        setNear(true);
      }
    }, { rootMargin: `${margin}px 0px` });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [margin]);
  return [ref, near] as const;
}
