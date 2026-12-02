// TMDB: posters and details with the owner's key (./lookups.ts, ./key.ts), and the check a new key gets before it's
// kept. No adapter: there's no account to read.
import sharp from "sharp";
import { defineServer } from "../../netlify/lib/sources";
import { ArtFetchError, lookupKit, MAX_DECODE_PIXELS, safeFetch } from "../../lib/art";
import { art, metadata, tmdbPoster } from "./lookups";
import manifest from "./manifest";
import "../../lib/capabilities/art.server";
import "../../lib/capabilities/metadata.server";

/** Where the key was sealed before it was TMDB's own setting: Settings → Maps and artwork's row (migration 0108). */
export const LEGACY_TMDB_KEY = "settings\nmaps-art\ntmdb";

/** A refusal the settings routes pass on as it is: its words, its status and why. */
class TmdbKeyProblem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly problem: "bad_key" | "unreachable",
  ) {
    super(message);
  }
}

export default defineServer(manifest, {
  capabilities: { art, metadata },
  settings: {
    legacy: { api_key: LEGACY_TMDB_KEY },
    // A new key finds a well-known film's poster before it's kept; the poster is Settings' sample.
    async check(next, changed) {
      if (!changed.has("api_key")) return;
      const key = next.values.api_key;
      const tried = typeof key === "string" && key ? await testTmdbKey(key) : ({ ok: false, reason: "rejected" } as const);
      if (!tried.ok)
        throw tried.reason === "rejected"
          ? new TmdbKeyProblem("TMDB didn't accept that key. Copy the API key (or the read access token) again from TMDB.", 400, "bad_key")
          : new TmdbKeyProblem("Couldn't reach TMDB. Try again in a minute.", 502, "unreachable");
      const { keepSamples } = await import("../../lib/static-map");
      await keepSamples({ poster: tried.poster });
      const now = new Date().toISOString();
      return { state: { problem: null, refused_at: null, checked_at: now, connected_at: now } };
    },
  },
});

/** A key works if TMDB finds a well-known film's poster with it. */
export async function testTmdbKey(key: string): Promise<{ ok: true; poster: Buffer } | { ok: false; reason: "rejected" | "unreachable" }> {
  try {
    const url = await tmdbPoster(lookupKit(manifest.id), "movie", "Paddington 2", 2017, key);
    if (!url) return { ok: false, reason: "unreachable" };
    const bytes = await safeFetch(url);
    const p = await sharp(bytes, { limitInputPixels: MAX_DECODE_PIXELS }).resize({ width: 240, height: 240, fit: "inside" }).webp({ quality: 76 }).toBuffer();
    return { ok: true, poster: p };
  } catch (error) {
    return { ok: false, reason: error instanceof ArtFetchError && error.reason === "http" && /^40[13]$/.test(error.message) ? "rejected" : "unreachable" };
  }
}
