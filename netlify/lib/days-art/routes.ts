/**
 * Artwork, day maps and their keys over REST. Every route needs full access
 * (the app's token or a full key). docs: security/outside-services.
 *
 *  - GET    /api/art/:id?size=sm|lg       a kept image (WebP). The bytes for an id never
 *                                         change, so it's cached for a year.
 *  - GET    /api/days/:date/map?theme=light|dark&size=card|full|tall
 *                                         the day's map (WebP, revalidated by ETag), or
 *                                         JSON { state } when there isn't one: no_key,
 *                                         key_rejected, no_places, unavailable.
 *  - GET    /api/maps-art                 whether keys can be kept here, and how much art.
 *  - GET    /api/maps-art/preview/light|dark|poster
 *                                         the sample from the last good check, so Settings
 *                                         shows what your maps and posters look like. Map
 *                                         and TMDB keys are set on their sources (Settings →
 *                                         Services), whose checks keep the samples
 *                                         (lib/static-map.ts, sources/themoviedb/server.ts).
 *
 * Nothing here logs a key, a place, a title or an image address.
 */
import { artCount, isArtId, readArt, type ArtSize } from "../../../lib/art";
import { isValidDate } from "../../../lib/dates";
import { secretBoxConfigured } from "../../../lib/secret-box";
import { openBytes } from "../../../lib/data-box";
import { dayMap, mapStore, sampleKey, SAMPLES, type MapSize, type MapTheme, type Sample } from "../../../lib/static-map";

type Json = (data: unknown, status?: number) => Response;

export const ART_CACHE = "private, max-age=31536000, immutable";
export const MAP_CACHE = "private, no-cache";

/** Handles /api/art/*, /api/days/:date/map and /api/maps-art/*; null for anything else. */
export async function handleArtRoutes(req: Request, url: URL, segments: string[], json: Json, cors: Record<string, string>): Promise<Response | null> {
  const [, first, second, third] = segments;

  if (first === "art" && segments.length === 3) {
    if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
    const size: ArtSize = url.searchParams.get("size") === "sm" ? "sm" : "lg";
    if (!isArtId(second)) return json({ error: "Not found" }, 404);
    const etag = `"${second}-${size}"`;
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": ART_CACHE, ...cors } });
    const bytes = await readArt(second, size);
    if (!bytes) return json({ error: "Not found" }, 404);
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": "image/webp", "Content-Length": String(bytes.length), "Cache-Control": ART_CACHE, ETag: etag, "X-Content-Type-Options": "nosniff", ...cors },
    });
  }

  if (first === "days" && segments.length === 4 && third === "map") {
    if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
    if (!isValidDate(second)) return json({ error: "Not found" }, 404);
    const theme: MapTheme = url.searchParams.get("theme") === "dark" ? "dark" : "light";
    const asked = url.searchParams.get("size");
    const size: MapSize = asked === "full" || asked === "tall" ? asked : "card";
    const map = await dayMap(second, theme, size);
    if (map.state !== "ready") {
      return new Response(JSON.stringify(map), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Map-State": map.state, ...cors } });
    }
    const etag = `"${map.etag}"`;
    const headers = {
      "Cache-Control": MAP_CACHE,
      ETag: etag,
      "X-Map-State": "ready",
      "X-Map-Stops": String(map.stops),
      // Headers are Latin-1: the © travels percent-encoded.
      "X-Map-Attribution": encodeURIComponent(map.attribution),
      "Access-Control-Expose-Headers": "X-Map-State, X-Map-Stops, X-Map-Attribution, ETag",
      ...cors,
    };
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(new Uint8Array(map.image), { headers: { ...headers, "Content-Type": "image/webp", "Content-Length": String(map.image.length), "X-Content-Type-Options": "nosniff" } });
  }

  if (first === "maps-art") {
    if (second === "preview" && segments.length === 4) {
      if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
      if (!SAMPLES.includes(third as Sample)) return json({ error: "Not found" }, 404);
      const sealed = await mapStore().get(sampleKey(third as Sample), { type: "arrayBuffer" });
      let bytes: Buffer | null = null;
      try {
        bytes = sealed ? openBytes(new Uint8Array(sealed)) : null;
      } catch {
        bytes = null;
      }
      if (!bytes) return json({ error: "Not found" }, 404);
      return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff", ...cors } });
    }
    if (segments.length !== 2) return json({ error: "Not found" }, 404);
    if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
    return json({ setup: { encryption: secretBoxConfigured() }, art_count: await artCount() });
  }

  return null;
}
