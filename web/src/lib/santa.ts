// Secret Santa online: every read is filtered by the database (row level security), so the page only
// ever receives what this person may see: their own pair before the reveal, all pairs after it,
// all pairs any time for the host. See supabase/migrations/20261203000000_secret_santa_online.sql.
import type { SupabaseClient } from "@supabase/supabase-js";

export type SantaGame = { id: string; code: string; host_id: string; title: string; budget: string | null; theme: string | null; reveal_at: string; drawn_at: string | null; created_at: string };
export type SantaPlayer = { game_id: string; user_id: string; name: string; joined_at: string };
export type SantaPair = { giver_id: string; receiver_id: string };
export type SantaMedia = { id: number; game_id: string; user_id: string; path: string; kind: "photo" | "video"; caption: string | null; created_at: string; url?: string };
export type SantaVote = { voter_id: string; category: VoteCat; media_id: number };
export type VoteCat = "funniest" | "surprise" | "creative";
export const CATS: [VoteCat, string][] = [["funniest", "Funniest Gift"], ["surprise", "Best Surprise"], ["creative", "Most Creative Santa"]];
export const BUCKET = "santa-media";
export const VIDEO_MAX_MB = 25;

/** Database messages come back as "...: <text>"; keep the human part. */
export const errText = (e: unknown) => {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/row-level security/i.test(m)) return "Not allowed yet. If the reveal just happened, wait a few seconds and try again.";
  return m.replace(/^.*?(?:exception|error):\s*/i, "").slice(0, 160) || "Something went wrong. Try again.";
};

export async function myGames(sb: SupabaseClient) {
  const { data, error } = await sb.from("santa_games").select("*").order("created_at", { ascending: false }).limit(30);
  if (error) throw error;
  return (data ?? []) as SantaGame[];
}

export async function createGame(sb: SupabaseClient, a: { title: string; budget: string; theme: string; revealAt: Date; play: boolean; name: string }) {
  const { data, error } = await sb.rpc("santa_create", { p_title: a.title, p_budget: a.budget, p_theme: a.theme, p_reveal_at: a.revealAt.toISOString(), p_play: a.play, p_name: a.name });
  if (error) throw error;
  return data as string;
}

export async function joinGame(sb: SupabaseClient, code: string, name: string) {
  const { data, error } = await sb.rpc("santa_join", { p_code: code, p_name: name });
  if (error) throw error;
  return data as string;
}

/** Everything about one game this person may see, in one go. */
export async function loadGame(sb: SupabaseClient, id: string) {
  const [g, p, pr, m, v, st] = await Promise.all([
    sb.from("santa_games").select("*").eq("id", id).maybeSingle(),
    sb.from("santa_players").select("*").eq("game_id", id).order("joined_at"),
    sb.from("santa_pairs").select("giver_id, receiver_id").eq("game_id", id),
    sb.from("santa_media").select("*").eq("game_id", id).order("created_at", { ascending: false }),
    sb.from("santa_votes").select("voter_id, category, media_id").eq("game_id", id),
    sb.rpc("santa_status", { p_game: id }),
  ]);
  for (const r of [g, p, pr, m, v, st]) if (r.error) throw r.error;
  const media = (m.data ?? []) as SantaMedia[];
  // Signed links are cached: signing again on every refresh gives a new link, which restarts playing videos.
  const need = media.map((x) => x.path).filter((p) => { const c = SIGNED.get(p); return !c || c.exp < Date.now() + 10 * 6e4; });
  if (need.length) {
    const { data: signed } = await sb.storage.from(BUCKET).createSignedUrls(need, 3600);
    (signed ?? []).forEach((s) => { if (s.path && s.signedUrl) SIGNED.set(s.path, { url: s.signedUrl, exp: Date.now() + 3600e3 }); });
  }
  media.forEach((x) => { x.url = SIGNED.get(x.path)?.url; });
  const status = ((st.data as { revealed: boolean }[] | null) ?? [])[0];
  return { revealed: !!status?.revealed, game: g.data as SantaGame | null, players: (p.data ?? []) as SantaPlayer[], pairs: (pr.data ?? []) as SantaPair[], media, votes: (v.data ?? []) as SantaVote[] };
}

const SIGNED = new Map<string, { url: string; exp: number }>();

export const rpc = async (sb: SupabaseClient, fn: string, args: Record<string, unknown>) => {
  const { error } = await sb.rpc(fn, args);
  if (error) throw error;
};

/** Uploads a photo (already made smaller) or a video into <game>/<login id>/, then records the post. */
export async function addPost(sb: SupabaseClient, gameId: string, authId: string, userId: string, file: Blob, ext: string, kind: "photo" | "video", caption: string) {
  const path = `${gameId}/${authId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw up.error;
  const { error } = await sb.from("santa_media").insert({ game_id: gameId, user_id: userId, path, kind, caption: caption.trim() || null });
  if (error) { await sb.storage.from(BUCKET).remove([path]); throw error; }
}

export async function removePost(sb: SupabaseClient, m: SantaMedia) {
  const { error } = await sb.from("santa_media").delete().eq("id", m.id);
  if (error) throw error;
  await sb.storage.from(BUCKET).remove([m.path]);
}

/** Host only: remove every file, then the game (players, pairs, posts and votes go with it). */
export async function deleteGame(sb: SupabaseClient, gameId: string, media: SantaMedia[]) {
  if (media.length) await sb.storage.from(BUCKET).remove(media.map((m) => m.path));
  await rpc(sb, "santa_delete", { p_game: gameId });
}

/** "2026-12-24T20:00" for an <input type="datetime-local"> in this phone's own time. */
export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
