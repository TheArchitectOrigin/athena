// Apple Music's player for its links in a note (lib/embeds.ts, the manifest's `embeds`): an album, playlist, song or
// station as a row, a music video as a video. One track of an album when the link picks one.
import { AUDIO_ALLOW, decodeSafe, words, type Player } from "../_shared/players";

const APPLE_MUSIC_TYPES = ["album", "playlist", "song", "music-video", "station"];

export function appleMusic(u: URL, host: string): Player | null {
  if (host !== "music.apple.com" && host !== "embed.music.apple.com") return null;
  const parts = u.pathname.split("/").filter(Boolean);
  const [cc, type, ...rest] = parts;
  if (!/^[a-z]{2}$/i.test(cc ?? "") || !APPLE_MUSIC_TYPES.includes(type)) return null;
  const id = rest[rest.length - 1];
  const slug = rest.length > 1 ? rest[0] : undefined;
  if (!id || !/^(\d{1,15}|pl\.[A-Za-z0-9-]{8,64}|ra\.[A-Za-z0-9.-]{4,64})$/.test(id)) return null;
  if (slug && !/^[^/?#]{1,200}$/.test(slug)) return null;
  const track = u.searchParams.get("i");
  const i = track && /^\d{1,15}$/.test(track) ? `?i=${track}` : "";
  const path = `${cc.toLowerCase()}/${type}/${slug ? `${encodeURIComponent(decodeSafe(slug))}/` : ""}${id}`;
  const single = type === "song" || !!i;
  return {
    kind: type === "music-video" ? "video" : "audio",
    embedUrl: `https://embed.music.apple.com/${path}${i}`,
    aspect: type === "music-video" ? 16 / 9 : null,
    ...(type === "music-video" ? {} : { height: single ? 175 : 450 }),
    ...(words(slug) ? { title: words(slug) } : {}),
    openUrl: `https://music.apple.com/${path}${i}`,
    allow: AUDIO_ALLOW,
  };
}
