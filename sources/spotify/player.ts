// Spotify's player for its links in a note (lib/embeds.ts, the manifest's `embeds`): a fixed-height row, compact for
// a track or an episode.
import { AUDIO_ALLOW, type Player } from "../_shared/players";

const SPOTIFY_TYPES = ["track", "album", "playlist", "episode", "show", "artist"];

export function spotify(u: URL, host: string): Player | null {
  if (host !== "open.spotify.com") return null;
  let parts = u.pathname.split("/").filter(Boolean);
  if (parts[0] === "embed") parts = parts.slice(1);
  if (/^intl-[a-z]{2}(-[a-z]{2})?$/i.test(parts[0] ?? "")) parts = parts.slice(1);
  const [type, id] = parts;
  if (!SPOTIFY_TYPES.includes(type) || !id || !/^[A-Za-z0-9]{22}$/.test(id)) return null;
  const compact = type === "track" || type === "episode";
  return { kind: "audio", embedUrl: `https://open.spotify.com/embed/${type}/${id}`, aspect: null, height: compact ? 152 : 352, openUrl: `https://open.spotify.com/${type}/${id}`, allow: AUDIO_ALLOW };
}
