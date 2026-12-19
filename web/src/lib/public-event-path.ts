export const isPublicEventId = (id: string) => /^[a-z0-9][a-z0-9-]{0,119}$/.test(id);
export const indexedEventPath = (id: string, city?: string) => city ? `/e/${city}/${id}/` : `/e/${id}/`;

export function readableEventSegment(title: string, id: string) {
  const slug = title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 65).replace(/^-+|-+$/g, "");
  return slug ? `${slug}--${id}` : id;
}

export const eventIdFromSegment = (segment: string) => segment.includes("--") ? segment.slice(segment.indexOf("--") + 2) : segment;

/** Canonical routes are relative to the deployed application, including its staging subpath. */
export function canonicalEventTarget(siteUrl: string, path: string, currentUrl: string) {
  if (!/^\/e\/(?:[a-z0-9][a-z0-9-]{0,119}\/)?[a-z0-9][a-z0-9-]{0,119}\/$/.test(path)) return null;
  const current = new URL(currentUrl);
  const basePath = new URL(siteUrl).pathname.replace(/\/+$/, "");
  const target = new URL(basePath + path, current.origin);
  if (current.pathname === target.pathname) return null;
  current.searchParams.delete("id");
  target.search = current.searchParams.toString();
  target.hash = current.hash;
  return target.href;
}
