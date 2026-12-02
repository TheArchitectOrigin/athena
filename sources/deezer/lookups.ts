// Deezer's album covers by name (lib/capabilities/art.ts): an album, a track's album, or an artist's best-known album.
import { musicKey, type ArtImplementation, type LookupKit } from "../../lib/capabilities/art";

/** An album title without the edition it is: "(Deluxe)", "[Remastered 2011]", " - EP", " - Single". */
const bareTitle = (t: string) =>
  musicKey(
    t
      .replace(/\s*[([][^)\]]*\b(deluxe|edition|remaster(ed)?|expanded|anniversary|bonus|version|explicit|clean|mono|stereo)\b[^)\]]*[)\]]/gi, "")
      .replace(/\s+-\s+(ep|single)\s*$/i, ""),
  );

export interface DeezerAlbum {
  title?: string;
  artist?: { name?: string };
  cover_xl?: string;
  cover_big?: string;
}

/** A Deezer cover address, unless it's the blank one Deezer gives an album without a cover. */
const deezerImage = (a: DeezerAlbum | undefined) => [a?.cover_xl, a?.cover_big].find((u): u is string => typeof u === "string" && /^https:\/\//.test(u) && !/\/images\/cover\/\//.test(u)) ?? null;

/**
 * The cover of the album that is this one: the same artist (exactly, as musicKey has it), then the same title, else
 * the same without its edition, else one that starts with the other ("Carrie & Lowell" for "Carrie & Lowell (10th
 * Anniversary Edition)"). No title: the artist's first, which Deezer ranks by how much it's played. Null when nothing
 * matches.
 */
export function deezerCoverOf(albums: DeezerAlbum[] | undefined, artist: string, title?: string): string | null {
  const who = musicKey(artist);
  const theirs = (albums ?? []).filter((a) => typeof a.artist?.name === "string" && musicKey(a.artist.name) === who && deezerImage(a));
  if (!title) return deezerImage(theirs[0]);
  const want = musicKey(title);
  const bare = bareTitle(title);
  const score = (a: DeezerAlbum) => {
    const t = musicKey(a.title ?? "");
    if (!t) return 0;
    if (t === want) return 3;
    if (bareTitle(a.title ?? "") === bare) return 2;
    return t.startsWith(bare) || bare.startsWith(t) ? 1 : 0;
  };
  let best: DeezerAlbum | undefined;
  let top = 0;
  for (const a of theirs) {
    const s = score(a);
    if (s > top) [best, top] = [a, s];
  }
  return deezerImage(best);
}

/** Deezer says it's busy with a 200 and an error body: thrown as a 429 (or a 503), so it's asked again later. */
async function deezerSearch<T>(kit: LookupKit, path: string, q: string): Promise<T[]> {
  const u = new URL(`https://api.deezer.com/search/${path}`);
  u.searchParams.set("q", q);
  u.searchParams.set("limit", "10");
  const body = await kit.json<{ data?: T[]; error?: { code?: number } }>(u, { maxBytes: 512 * 1024 });
  if (body.error) throw kit.fail(body.error.code === 4 ? 429 : 503);
  return Array.isArray(body.data) ? body.data : [];
}

/** A quoted term for Deezer's advanced search. */
const dq = (s: string) => `"${s.replace(/"/g, " ").trim()}"`;

/**
 * The cover for an album, a track's album, or (no title) the artist's best-known album, by name. Its field search
 * ("artist:… album:…") first; when that finds nothing (it misses some tracks), the plain words, held to the same match.
 */
export async function deezerCover(kit: LookupKit, album: { artist: string; title?: string; track?: boolean }): Promise<string | null> {
  if (!musicKey(album.artist)) return null;
  const title = album.title && musicKey(album.title) ? album.title : undefined;
  const search = async <T>(path: string, fields: string, words: string) => {
    const found = await deezerSearch<T>(kit, path, fields);
    return found.length ? found : deezerSearch<T>(kit, path, words);
  };
  if (album.track && title) {
    const tracks = await search<{ title?: string; artist?: { name?: string }; album?: DeezerAlbum }>("track", `artist:${dq(album.artist)} track:${dq(title)}`, `${album.artist} ${title}`);
    // A track's album: matched on the track's own title and artist, its album's cover.
    const hit = tracks.find((t) => typeof t.artist?.name === "string" && musicKey(t.artist.name) === musicKey(album.artist) && bareTitle(t.title ?? "") === bareTitle(title) && deezerImage(t.album));
    return deezerImage(hit?.album);
  }
  const albums = title ? await search<DeezerAlbum>("album", `artist:${dq(album.artist)} album:${dq(title)}`, `${album.artist} ${title}`) : await search<DeezerAlbum>("album", `artist:${dq(album.artist)}`, album.artist);
  return deezerCoverOf(albums, album.artist, title);
}

export const art: ArtImplementation = {
  image: async (q, kit) => ("album" in q ? deezerCover(kit, q.album) : null),
};
