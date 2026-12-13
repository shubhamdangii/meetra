export const isPublicEventId = (id: string) => /^[a-z0-9][a-z0-9-]{0,119}$/.test(id);
export const indexedEventPath = (id: string) => `/e/${id}/`;

export function readableEventSegment(title: string, id: string) {
  const slug = title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 65).replace(/^-+|-+$/g, "");
  return slug ? `${slug}--${id}` : id;
}

export const eventIdFromSegment = (segment: string) => segment.includes("--") ? segment.slice(segment.indexOf("--") + 2) : segment;
