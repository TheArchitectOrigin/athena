// Vimeo's player for its links in a note (lib/sources/types.ts EmbedRule.read): the video's id and, for an unlisted
// one, its privacy hash, on player.vimeo.com. Nothing else from the pasted address is carried over.
import { on, VIDEO_ALLOW, type Player } from "../_shared/players";

export function vimeo(u: URL, host: string): Player | null {
  if (!on(host, "vimeo.com")) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  let hash: string | undefined;
  if (host === "player.vimeo.com") {
    if (parts[0] !== "video") return null;
    id = parts[1];
    hash = u.searchParams.get("h") ?? undefined;
  } else {
    // vimeo.com/123, vimeo.com/123/abcdef (unlisted), vimeo.com/channels/x/123, vimeo.com/groups/x/videos/123, vimeo.com/showcase/x/video/123
    const at = parts.findIndex((p) => /^\d{5,12}$/.test(p));
    if (at < 0) return null;
    id = parts[at];
    const next = parts[at + 1];
    if (next && /^[0-9a-f]{6,20}$/i.test(next)) hash = next;
    hash ??= u.searchParams.get("h") ?? undefined;
  }
  if (!id || !/^\d{5,12}$/.test(id)) return null;
  const h = hash && /^[0-9a-f]{6,20}$/i.test(hash) ? `?h=${hash}` : "";
  return { kind: "video", embedUrl: `https://player.vimeo.com/video/${id}${h}`, aspect: 16 / 9, openUrl: u.toString(), allow: VIDEO_ALLOW };
}
