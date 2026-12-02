// Spotify's genres for Music's genre radar (netlify/lib/music-genres.ts): one search for the artist by name
// (`/search?type=artist`), whose artists carry their genres. Only an exact name match counts. Spotify has been listing
// fewer genres since 2025, so an answer with none falls through to MusicBrainz. Only the artist's name is sent.
import { artistKey } from "../../lib/genre-mix";
import type { GenreLookup } from "../../netlify/lib/sources";
import { spotifyGet } from "./adapter";

export interface SpotifyArtist {
  name?: string;
  genres?: string[];
}

/** The genres of the artist whose name matches exactly; null when none does. */
export function spotifyGenres(items: SpotifyArtist[] | undefined, name: string): string[] | null {
  const key = artistKey(name);
  const hit = (items ?? []).find((a) => typeof a.name === "string" && artistKey(a.name) === key);
  if (!hit) return null;
  return (hit.genres ?? []).filter((g): g is string => typeof g === "string" && g.trim() !== "").map((g) => g.trim().toLowerCase());
}

export const spotifyGenreLookup: GenreLookup = {
  open(connector, secrets) {
    const get = spotifyGet(connector, secrets);
    return async (name) => {
      const r = (await get("/search", { q: `artist:${name}`, type: "artist", limit: 10 })) as { artists?: { items?: SpotifyArtist[] } };
      return spotifyGenres(r?.artists?.items, name);
    };
  },
};
