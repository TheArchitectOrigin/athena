// Framer's player for its links in a note (lib/sources/types.ts EmbedRule.read).
import type { Player } from "../_shared/players";

/** A published Framer site (name.framer.website, name.framer.app). The editor and custom domains aren't recognised. */
export function framer(u: URL, host: string): Player | null {
  const m = /^([a-z0-9][a-z0-9-]{0,62})\.framer\.(website|app)$/.exec(host);
  if (!m) return null;
  const path = u.pathname.replace(/\/+$/, "");
  const embedUrl = `https://${host}${path}`;
  return { kind: "canvas", embedUrl, aspect: 16 / 10, openUrl: embedUrl || `https://${host}/`, allow: "fullscreen" };
}
