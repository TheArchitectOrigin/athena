// What the players for links in a note share (lib/embeds.ts EmbedRule.read): the host check, a slug read as words,
// a start time, and the iframe's allow lists. Each player takes the pasted address (https, no credentials) and its
// lower-case host, and builds the player's address from the ids in it, on the provider's own embed host.
import type { Embed } from "../../lib/embeds";

export type Player = Omit<Embed, "provider">;

export const VIDEO_ALLOW = "autoplay; encrypted-media; fullscreen; picture-in-picture";
export const AUDIO_ALLOW = "autoplay; encrypted-media; fullscreen";

/** host is `domain` or a subdomain of it, at a dot. */
export const on = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** A slug from an address as words, or undefined. */
export const words = (slug: string | undefined) => {
  if (!slug) return undefined;
  let s: string;
  try {
    s = decodeURIComponent(slug);
  } catch {
    s = slug;
  }
  s = s.replace(/[+_]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
  return s && s.length <= 200 ? s : undefined;
};

export function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** "1h2m3s", "90", "90s" or "1:30" as whole seconds, or undefined. */
export function startSeconds(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const t = raw.trim();
  if (/^\d+s?$/.test(t)) return Number(t.replace("s", "")) || undefined;
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (hms && (hms[1] || hms[2] || hms[3])) return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0) || undefined;
  const clock = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(t);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) || undefined;
  return undefined;
}
