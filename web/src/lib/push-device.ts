import type { SupabaseClient } from "@supabase/supabase-js";
/** Revoke this device before signing out; never silently transfer personal alerts between accounts. */
export async function disconnectDevicePush(client: SupabaseClient | null): Promise<boolean> {
  try { localStorage.removeItem("minglos-push-owner"); } catch {}
  try {
    if (!("serviceWorker" in navigator)) return true;
    const reg = await navigator.serviceWorker.getRegistration(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`);
    try { (await reg?.getNotifications())?.forEach(n => n.close()); } catch { /* still revoke the subscription */ }
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return true;
    let closed = false, removed = false;
    try { closed = await sub.unsubscribe(); } catch { /* also attempt server removal */ }
    if (client) {
      try { const { error } = await client.rpc("remove_my_push_sub", { p_endpoint: sub.endpoint }); removed = !error; } catch { /* stale endpoints are pruned by the sender */ }
    }
    return closed || removed;
  } catch { return false; }
}
