// MusicBrainz's genres (lib/capabilities/genres.ts): one search, whose artists carry their community tags with vote
// counts, strongest kept first.
import type { GenresImplementation } from "../../lib/capabilities/genres";
import { artistKey } from "../../lib/genre-mix";

export interface MbArtist {
  name?: string;
  score?: number;
  aliases?: Array<{ name?: string }>;
  tags?: Array<{ name?: string; count?: number }>;
}

/** The best-scoring artist whose name (or an alias) matches; its tags with votes, most voted first. Null when none matches. */
export function musicbrainzGenres(artists: MbArtist[] | undefined, name: string): string[] | null {
  const key = artistKey(name);
  const named = (a: MbArtist) => [a.name, ...(a.aliases ?? []).map((x) => x.name)].some((n) => typeof n === "string" && artistKey(n) === key);
  const hit = (artists ?? []).filter((a) => (a.score ?? 0) >= 80 && named(a)).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
  if (!hit) return null;
  return (hit.tags ?? [])
    .filter((t): t is { name: string; count?: number } => typeof t.name === "string" && t.name.trim() !== "" && (t.count ?? 0) > 0)
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .slice(0, 10)
    .map((t) => t.name.trim().toLowerCase());
}

/** A Lucene phrase for MusicBrainz's search: quotes and backslashes escaped. */
export function mbPhrase(name: string): string {
  return `"${name.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

export const genres: GenresImplementation = {
  async artist(name, kit) {
    const u = new URL("https://musicbrainz.org/ws/2/artist");
    u.searchParams.set("query", `artist:${mbPhrase(name)}`);
    u.searchParams.set("limit", "5");
    u.searchParams.set("fmt", "json");
    const r = await kit.json<{ artists?: MbArtist[] }>(u, { maxBytes: 512 * 1024 });
    return musicbrainzGenres(r.artists, name);
  },
};
