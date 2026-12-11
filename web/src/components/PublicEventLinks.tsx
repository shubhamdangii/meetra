"use client";

import { createContext, useContext } from "react";
import { eventUrl } from "@/lib/events";
import { indexedEventPath } from "@/lib/public-event-path";

const IndexedEvents = createContext<readonly string[]>([]);

export function PublicEventLinks({ ids, children }: { ids: readonly string[]; children: React.ReactNode }) {
  return <IndexedEvents.Provider value={ids}>{children}</IndexedEvents.Provider>;
}

export function usePublicEventPath(id: string) {
  return useContext(IndexedEvents).includes(id) ? indexedEventPath(id) : eventUrl(id);
}
