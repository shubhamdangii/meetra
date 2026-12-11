"use client";

import { createContext, useContext } from "react";
import { eventUrl } from "@/lib/events";

type PublicLinks = {
  events: Record<string, string>;
  hosts: Record<number, string>;
  memories: Record<string, string>;
};

const PublicContentPaths = createContext<PublicLinks>({ events: {}, hosts: {}, memories: {} });

export function PublicEventLinks({ children, ...links }: PublicLinks & { children: React.ReactNode }) {
  return <PublicContentPaths.Provider value={links}>{children}</PublicContentPaths.Provider>;
}

export const usePublicContentPaths = () => useContext(PublicContentPaths);

export function usePublicEventPath(id: string) {
  return usePublicContentPaths().events[id] ?? eventUrl(id);
}
