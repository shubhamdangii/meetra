// Secret Santa online: every read is filtered by the database (row level security), so the page only
// ever receives what this person may see: their own pair before the reveal, all pairs after it,
// all pairs any time for the host. See supabase/migrations/20261203000000_secret_santa_online.sql.
import type { SupabaseClient } from "@supabase/supabase-js";

export type SantaGame = { id: string; code: string; host_id: string; title: string; budget: string | null; theme: string | null; reveal_at: string; drawn_at: string | null; created_at: string; current_round: number; join_open: boolean; join_until: string | null; assignment_revision?: number; draw_needs_repair?: boolean; deleting?: boolean };
export type SantaPlayer = { game_id: string; user_id: string; name: string; joined_at: string; status: "active" | "left" | "removed"; last_seen_at: string; can_rejoin: boolean; joined_round: number };
export type SantaJoinRequest = { game_id: string; user_id: string; name: string; status: "pending" | "accepted_current" | "queued_next" | "rejected"; requested_at: string };
export type SantaPair = { giver_id: string; receiver_id: string };
export type SantaHistoryPair = SantaPair & { round_no: number };
export type SantaMedia = { id: number; game_id: string; user_id: string; path: string; kind: "photo" | "video"; caption: string | null; created_at: string; round_no: number; url?: string };
export type SantaVote = { voter_id: string; category: VoteCat; media_id: number; round_no: number };
export type SantaRoom = { revealed: boolean; server_now: string; current_round: number; draw_status: "not_started" | "in_progress" | "completed"; join_open: boolean; join_until: string | null; pending_requests: number; my_request_status: SantaJoinRequest["status"] | null; assignment_revision?: number };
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
export type SantaData = { receivedAt: number; revealed: boolean; game: SantaGame | null; players: SantaPlayer[]; pairs: SantaPair[]; media: SantaMedia[]; votes: SantaVote[]; requests: SantaJoinRequest[]; room: SantaRoom | null };
export async function loadGame(sb: SupabaseClient, id: string, accountId = "", attempt = 0): Promise<SantaData> {
  const g = await sb.from("santa_games").select("*").eq("id", id).maybeSingle();
  if (g.error) throw g.error;
  if (!g.data) return { receivedAt: performance.now(), revealed: false, game: null, players: [] as SantaPlayer[], pairs: [] as SantaPair[], media: [] as SantaMedia[], votes: [] as SantaVote[], requests: [] as SantaJoinRequest[], room: null as SantaRoom | null };
  const round = Number(g.data.current_round ?? 1);
  const [p, pr, m, v, requests, st] = await Promise.all([
    sb.from("santa_players").select("*").eq("game_id", id).order("joined_at"),
    sb.from("santa_pairs").select("giver_id, receiver_id").eq("game_id", id).eq("round_no", round),
    sb.from("santa_media").select("*").eq("game_id", id).eq("round_no", round).order("created_at", { ascending: false }),
    sb.from("santa_votes").select("voter_id, category, media_id, round_no").eq("game_id", id).eq("round_no", round),
    sb.from("santa_join_requests").select("*").eq("game_id", id).order("requested_at", { ascending: true }),
    sb.rpc("santa_status", { p_game: id }),
  ]);
  for (const r of [p, pr, m, v, requests, st]) if (r.error) throw r.error;
  const status = ((st.data as SantaRoom[] | null) ?? [])[0];
  const receivedAt = performance.now();
  // A new round may start between the initial room query and the parallel reads.
  if (status && (status.current_round !== round || (status.assignment_revision != null && status.assignment_revision !== Number(g.data.assignment_revision ?? 1)))) {
    if (attempt < 2) return loadGame(sb, id, accountId, attempt + 1);
    throw new Error("The room just changed. Try again.");
  }
  const media = (m.data ?? []) as SantaMedia[];
  // Signed links are cached: signing again on every refresh gives a new link, which restarts playing videos.
  const need = media.map((x) => x.path).filter((p) => { const c = SIGNED.get(`${accountId}:${p}`); return !c || c.exp < Date.now() + 60e3; });
  if (need.length) {
    const { data: signed } = await sb.storage.from(BUCKET).createSignedUrls(need, 300);
    (signed ?? []).forEach((s) => { if (s.path && s.signedUrl) SIGNED.set(`${accountId}:${s.path}`, { url: s.signedUrl, exp: Date.now() + 300e3 }); });
  }
  media.forEach((x) => { x.url = SIGNED.get(`${accountId}:${x.path}`)?.url; });
  return { receivedAt, revealed: !!status?.revealed, game: g.data as SantaGame, players: (p.data ?? []) as SantaPlayer[], pairs: (pr.data ?? []) as SantaPair[], media, votes: (v.data ?? []) as SantaVote[], requests: (requests.data ?? []) as SantaJoinRequest[], room: status ?? null };
}

const SIGNED = new Map<string, { url: string; exp: number }>();

export const rpc = async (sb: SupabaseClient, fn: string, args: Record<string, unknown>) => {
  const { error } = await sb.rpc(fn, args);
  if (error) throw error;
};

/** Uploads a photo (already made smaller) or a video into <game>/<login id>/, then records the post. */
export async function addPost(sb: SupabaseClient, gameId: string, authId: string, userId: string, round: number, file: Blob, ext: string, kind: "photo" | "video", caption: string) {
  const path = `${gameId}/${authId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw up.error;
  const { error } = await sb.from("santa_media").insert({ game_id: gameId, user_id: userId, round_no: round, path, kind, caption: caption.trim() || null });
  if (error) { await sb.storage.from(BUCKET).remove([path]); throw error; }
}

export async function removePost(sb: SupabaseClient, m: SantaMedia) {
  const removed = await sb.storage.from(BUCKET).remove([m.path]);
  if (removed.error) throw removed.error;
  const { error } = await sb.from("santa_media").delete().eq("id", m.id);
  if (error) throw error;
}

/** Host only: remove every file, then the game (players, pairs, posts and votes go with it). */
export async function deleteGame(sb: SupabaseClient, gameId: string) {
  const { data, error } = await sb.rpc("santa_prepare_delete", { p_game: gameId });
  if (error) throw error;
  const paths = (data ?? []) as string[];
  for (let i = 0; i < paths.length; i += 100) {
    const result = await sb.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    if (result.error) throw result.error;
  }
  // Database refuses final deletion if any storage object is still present.
  await rpc(sb, "santa_delete", { p_game: gameId });
}

export async function roundHistory(sb: SupabaseClient, gameId: string) {
  const { data, error } = await sb.rpc("santa_round_history", { p_game: gameId });
  if (error) throw error;
  return (data ?? []) as SantaHistoryPair[];
}

/** "2026-12-24T20:00" for an <input type="datetime-local"> in this phone's own time. */
export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
