// Read-only public build config. Staging must never fall back to the live backend.
import fs from "node:fs/promises";

export async function readPublicBuildConfig() {
  const source = await fs.readFile("src/lib/config.ts", "utf8");
  const fallback = name => source.match(new RegExp('process\\.env\\.' + name + '\\s*\\|\\|\\s*"([^"]+)"'))?.[1];
  const staging = process.env.NEXT_PUBLIC_APP_ENV === "staging";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || (staging ? "" : fallback("NEXT_PUBLIC_SUPABASE_URL"));
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || (staging ? "" : fallback("NEXT_PUBLIC_SUPABASE_ANON_KEY"));
  const expected = staging ? "xzpujadspyhrtassekkd.supabase.co" : "eqzwolwhecotwiphmjrd.supabase.co";
  let origin;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.host !== expected || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") throw Error();
    origin = parsed.origin;
    if (!key?.startsWith("sb_publishable_")) {
      const claim = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8"));
      if (claim.role !== "anon" || claim.ref !== expected.split(".")[0]) throw Error();
    }
  } catch {
    throw Error("Public image build requires the matching environment's URL and public anon key.");
  }
  return { origin, key };
}
