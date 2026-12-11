export const isPublicEventId = (id: string) => /^[a-z0-9][a-z0-9-]{0,119}$/.test(id);
export const indexedEventPath = (id: string) => `/e/${id}/`;
