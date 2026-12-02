// TMDB: posters and details with the owner's key (./lookups.ts, ./key.ts), and Settings' test of a key. No adapter:
// there's no account to read.
import sharp from "sharp";
import { defineServer } from "../../netlify/lib/sources";
import { ArtFetchError, lookupKit, MAX_DECODE_PIXELS, safeFetch } from "../../lib/art";
import { art, metadata, tmdbPoster } from "./lookups";
import manifest from "./manifest";
import "../../lib/capabilities/art.server";
import "../../lib/capabilities/metadata.server";

export default defineServer(manifest, { capabilities: { art, metadata } });

/** For Settings' test: the key works if TMDB finds a well-known film's poster. */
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
