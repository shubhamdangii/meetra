export type HostIdentity = { status: "none" | "active" | "inactive"; id: number | null };
export const NO_HOST: HostIdentity = { status: "none", id: null };

/** Only the server-returned active host identity unlocks host navigation. */
export function hostIdentity(data: unknown): HostIdentity {
  if (!data || typeof data !== "object") return NO_HOST;
  const row = data as { status?: string; id?: number };
  const id = Number.isSafeInteger(row.id) && Number(row.id) > 0 ? Number(row.id) : null;
  return { status: row.status === "active" ? "active" : "inactive", id };
}
export const HOST_DASHBOARD = "/host/?dashboard=1";
export const HOST_CREATE = "/host/?new=1";
export const HOST_EDIT = "/host/?profile=1";
export function ownHostProfileHref(host: HostIdentity): string | null {
  return host.status === "active" ? host.id ? `/host-profile/?id=${host.id}` : HOST_EDIT : null;
}
export function hostEntryAction(params: Pick<URLSearchParams, "get">): "create" | "profile" | "dashboard" | null {
  return params.get("new") === "1" ? "create" : params.get("profile") === "1" ? "profile" : params.get("dashboard") === "1" ? "dashboard" : null;
}
