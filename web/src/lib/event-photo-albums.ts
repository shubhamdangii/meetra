/** The server also validates the URL; never use this as an access check. */
export function normalizeDriveFolder(value: string): string | null {
  const v = value.trim();
  if (v.length > 600) return null;
  const m = /^https:\/\/drive\.google\.com\/drive\/(?:u\/[0-9]+\/)?folders\/([A-Za-z0-9_-]{8,180})\/?(?:\?[A-Za-z0-9_-]+=[A-Za-z0-9_-]+(?:&[A-Za-z0-9_-]+=[A-Za-z0-9_-]+)*)?$/.exec(v);
  if (!m) return null;
  const resource = /[?&]resourcekey=([A-Za-z0-9_-]{1,200})(?:&|$)/.exec(v);
  return "https://drive.google.com/drive/folders/" + m[1] + (resource ? "?resourcekey=" + resource[1] : "");
}
export const validPhotoRef = (ref: string) => /^[A-Za-z0-9_-]{1,100}$/.test(ref);
export const eventPhotoPath = (ref: string) => "/event-photos/?id=" + encodeURIComponent(ref);
export type AlbumAccess = { can_manage: boolean; eligible: boolean; title?: string; revision?: number; recipient_count?: number | null; album: { drive_url: string; updated_at: string } | null };
export type AlbumListItem = { plan_ref: string; title: string; updated_at: string };
export type PublishResult = { changed: boolean; revision: number; notified: number; whatsapp_queued: number };
