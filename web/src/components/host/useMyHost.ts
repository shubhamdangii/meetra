"use client";
import { useState, useEffect } from "react";
import { useAuth } from "../AuthProvider";

export type MyHost = { id: number; name: string; city_slug: string; bio: string; photo_url: string | null; status: string; avg_rating: number | null; reviews: number;
  /** only the host themself gets these (for Edit profile) */
  cover_preset?: number | null; gallery?: string[]; phone?: string | null; email?: string | null; instagram?: string | null };

/** Loads the logged-in member's host profile (null = not a host, undefined = still loading). */
/** rev: bump it to load again (the /host/ page does when the application changes live). */
export function useMyHost(rev = 0) {
  const auth = useAuth();
  const account = auth.session?.user.id;
  const [result, setResult] = useState<{ account: string; host: MyHost | null | "error" }>();
  useEffect(() => {
    const client = auth.client;
    if (!auth.ready || !client || !account) return;
    let current = true;
    const save = (host: MyHost | null | "error") => {
      if (current) setResult({ account, host });
    };
    void client.rpc("my_host").then(
      ({ data, error }) => save(error ? "error" : (data as MyHost | null)),
      () => save("error"),
    );
    return () => { current = false; };
  }, [auth.ready, auth.client, account, rev]);
  if (!account) return null;
  return result?.account === account ? result.host : undefined;
}

