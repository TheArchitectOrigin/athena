/**
 * The art capability: a cover or a poster found by name, from a service with no account. A book's cover by ISBN or
 * by title, an album's cover by artist and title, a film's or a show's poster by title.
 *
 * A source provides it by listing `art` under capabilities in its manifest (ArtMeta: the kinds it finds and the hosts
 * its images are on) and implementing ArtImplementation in its server module. One with no account has a "public"
 * connection and isn't in the "Add an account" directory. lib/art.ts asks each source that finds a kind, lowest
 * manifest `order` first, until one has an image, then keeps the image and remembers the answer. It knows nothing
 * else about any of them.
 *
 * A source's art for its own links (sources/<id>/art.ts: a Spotify cover, a Steam header) is different: it reads the
 * link, not a name. Pure: shared with the manifests.
 */

/** What can be looked up by name. */
export const ART_QUERY_KINDS = ["isbn", "book", "album", "film", "show"] as const;
export type ArtQueryKind = (typeof ART_QUERY_KINDS)[number];

/** One thing to find art for. Books and albums have covers; films and shows have posters. */
export type ArtQuery =
  | { isbn: string }
  | { book: { title: string; author?: string } }
  /** An album by name; a track's album when `track`; no title: the artist's best-known album. Always an album cover, never the artist. */
  | { album: { artist: string; title?: string; track?: boolean } }
  | { film: { title: string; year?: number } }
  | { show: { title: string; year?: number } };

/** What a manifest says under capabilities.art. */
export interface ArtMeta {
  /** The kinds it finds. */
  kinds: ArtQueryKind[];
  /** Every host its images are on. One that starts with "." takes any subdomain (".us.archive.org"). */
  images: string[];
  /**
   * What starts the keys lib/art.ts remembers its answers under. Defaults to the source's id and a colon. Never change
   * it: every image would be fetched again.
   */
  keyPrefix?: string;
}

/**
 * What a lookup fetches with (lib/art.ts lookupKit): JSON from the source's own hosts (its manifest's `hosts` that
 * aren't image hosts), https only, redirects checked, 6 seconds and a size cap. It throws when the service can't be
 * reached or answers with an error status.
 */
export interface LookupKit {
  json<T>(url: string | URL, opts?: { headers?: Record<string, string>; maxBytes?: number }): Promise<T>;
  /** The error to throw when the service answers 200 but says something went wrong: 429 or 5xx is asked again later. */
  fail(status: number): Error;
}

export interface ArtImplementation {
  /** False when it can't be asked yet (no key). Its queries are skipped, not remembered as having no art. */
  ready?(): Promise<boolean>;
  /** The image's address, on one of its `images` hosts, or null when it has none. Throws when it can't be reached. */
  image(query: ArtQuery, kit: LookupKit): Promise<string | null>;
}

/** The kind of a query, or null for anything else (an image address, a link's own art). */
export function artQueryKind(q: object): ArtQueryKind | null {
  for (const k of ART_QUERY_KINDS) if (k in q) return k;
  return null;
}

/** A title folded for a key: "The Wager" and "the wager " match. */
const fold = (s: string | undefined) => (s ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** An artist or album name compared loosely: case, accents, "&", punctuation and a leading "The" don't count. */
export const musicKey = (t: string) =>
  t
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the /, "");

/** An ISBN's digits, or null when it isn't one. */
export function isbnOf(raw: string): string | null {
  const isbn = raw.replace(/[^0-9Xx]/g, "").toUpperCase();
  return isbn.length === 10 || isbn.length === 13 ? isbn : null;
}

/**
 * A query's identity, before a source's prefix: "isbn:…", "book:title|author", "album:artist|title",
 * "track:artist|title", "artist:artist", "movie:title|year", "tv:title|year". Null when there's nothing to look up.
 */
export function artQueryKey(q: ArtQuery): string | null {
  if ("isbn" in q) {
    const isbn = isbnOf(q.isbn);
    return isbn ? `isbn:${isbn}` : null;
  }
  if ("book" in q) return fold(q.book.title) ? `book:${fold(q.book.title)}|${fold(q.book.author)}` : null;
  if ("album" in q) {
    const artist = musicKey(q.album.artist);
    if (!artist) return null;
    const title = musicKey(q.album.title ?? "");
    return title ? `${q.album.track ? "track" : "album"}:${artist}|${title}` : `artist:${artist}`;
  }
  if ("film" in q) return fold(q.film.title) ? `movie:${fold(q.film.title)}|${q.film.year ?? ""}` : null;
  if ("show" in q) return fold(q.show.title) ? `tv:${fold(q.show.title)}|${q.show.year ?? ""}` : null;
  return null;
}

/** host is on the list: exactly, or under an entry that starts with ".". */
export function hostListed(host: string, list: readonly string[]): boolean {
  const h = host.toLowerCase();
  return list.some((e) => (e.startsWith(".") ? h.endsWith(e) && h.length > e.length : h === e));
}

/** What's wrong with a manifest's capabilities.art, in words; empty when it's right. */
export function artMetaProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["capabilities.art: { kinds, images }"];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (!["kinds", "images", "keyPrefix"].includes(k)) out.push(`capabilities.art: unknown field ${k}`);
  if (!Array.isArray(o.kinds) || !o.kinds.length || !o.kinds.every((k) => (ART_QUERY_KINDS as readonly unknown[]).includes(k))) out.push(`capabilities.art.kinds: some of ${ART_QUERY_KINDS.join(", ")}`);
  if (!Array.isArray(o.images) || !o.images.length || !o.images.every((h) => typeof h === "string" && /^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h))) out.push("capabilities.art.images: the hosts its images are on");
  if (o.keyPrefix !== undefined && (typeof o.keyPrefix !== "string" || !/^([a-z0-9]+:)?$/.test(o.keyPrefix))) out.push('capabilities.art.keyPrefix: "" or a word and a colon');
  return out;
}
