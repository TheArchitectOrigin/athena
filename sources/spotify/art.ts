// Spotify's public art for its links (lib/art.ts ArtLookup): an album, track, episode or show's cover through
// Spotify's oEmbed, no key. Never a profile.
import type { ArtLookup } from "../../lib/art";

/** "album/1EoDsNmgTLtmwe1BDAVxV5" from a Spotify link to an album, track, episode or show; null otherwise. */
export function spotifyPath(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.hostname !== "open.spotify.com") return null;
    const m = /^\/(?:intl-[a-z-]+\/)?(album|track|episode|show)\/([A-Za-z0-9]{10,40})\/?$/.exec(u.pathname);
    return m ? `${m[1]}/${m[2]}` : null;
  } catch {
    return null;
  }
}

const art: ArtLookup = {
  kinds: ["listened", "track", "album"],
  fromLink: (url) => (spotifyPath(url) ? url : null),
  key: (ref) => (spotifyPath(ref) ? `spotify:${spotifyPath(ref)}` : null),
  async fetch(ref, { safeFetch, artUrlAllowed }) {
    const path = spotifyPath(ref);
    if (!path) return null;
    const u = new URL("https://open.spotify.com/oembed");
    u.searchParams.set("url", `https://open.spotify.com/${path}`);
    const body = JSON.parse((await safeFetch(u.toString(), { accept: "json", maxBytes: 64 * 1024 })).toString("utf8")) as { thumbnail_url?: string };
    const url = typeof body.thumbnail_url === "string" && artUrlAllowed(body.thumbnail_url) ? body.thumbnail_url : null;
    return url ? await safeFetch(url) : null;
  },
};
export default art;
