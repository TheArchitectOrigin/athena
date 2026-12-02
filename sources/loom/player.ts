// Loom's player for its links in a note (lib/sources/types.ts EmbedRule.read): a share or embed address's video id,
// on www.loom.com/embed.
import { on, VIDEO_ALLOW, type Player } from "../_shared/players";

export function loom(u: URL, host: string): Player | null {
  if (!on(host, "loom.com")) return null;
  const [kind, id] = u.pathname.split("/").filter(Boolean);
  if ((kind !== "share" && kind !== "embed") || !id || !/^[0-9a-f]{32}$/i.test(id)) return null;
  return { kind: "video", embedUrl: `https://www.loom.com/embed/${id.toLowerCase()}`, aspect: 16 / 9, openUrl: u.toString(), allow: VIDEO_ALLOW };
}
