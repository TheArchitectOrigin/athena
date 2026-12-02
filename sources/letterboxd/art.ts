// Letterboxd's public art for its film links (lib/art.ts ArtLookup): the poster a film page names in its structured
// data. Never a member's page.
import type { ArtLookup } from "../../lib/art";

/** "past-lives" from a Letterboxd film or diary link (letterboxd.com/film/x/ or letterboxd.com/<member>/film/x/…). */
export function letterboxdFilm(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.hostname !== "letterboxd.com" && u.hostname !== "www.letterboxd.com") return null;
    const m = /^\/(?:[A-Za-z0-9_]+\/)?film\/([a-z0-9-]{1,120})(?:\/|$)/.exec(u.pathname);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** The poster a Letterboxd film page names in its structured data (JSON-LD "image"), or null. */
export function letterboxdPagePoster(html: string, allowed: (src: string) => boolean): string | null {
  for (const m of html.matchAll(/"image"\s*:\s*"(https:\/\/a\.ltrbxd\.com\/resized\/film-poster\/[^"]+)"/g)) {
    const src = m[1].replace(/\\\//g, "/");
    if (allowed(src)) return src;
  }
  return null;
}

/** Letterboxd's diary RSS puts the poster in the item's description: its address, or null. */
export function letterboxdPoster(descriptionHtml: string | null | undefined, allowed: (src: string) => boolean): string | null {
  const m = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(descriptionHtml ?? "");
  if (!m) return null;
  const src = m[1].replace(/&amp;/g, "&");
  return allowed(src) ? src : null;
}

const art: ArtLookup = {
  kinds: ["watched", "film"],
  fromLink: (url) => (letterboxdFilm(url) ? url : null),
  key: (ref) => (letterboxdFilm(ref) ? `lbx:${letterboxdFilm(ref)}` : null),
  async fetch(ref, { safeFetch, artUrlAllowed }) {
    const slug = letterboxdFilm(ref);
    if (!slug) return null;
    const page = (await safeFetch(`https://letterboxd.com/film/${slug}/`, { accept: "html", maxBytes: 1024 * 1024 })).toString("utf8");
    const url = letterboxdPagePoster(page, (src) => artUrlAllowed(src));
    return url ? await safeFetch(url) : null;
  },
};
export default art;
