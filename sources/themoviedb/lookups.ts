// TMDB's lookups (lib/capabilities/art.ts, metadata.ts): a film's or show's poster, and its genres, running time, year
// and keywords. One search serves both. Every lookup needs the owner's key (./key.ts).
import type { ArtImplementation, LookupKit } from "../../lib/capabilities/art";
import { ArtFetchError } from "../../lib/art";
import type { MetadataImplementation } from "../../lib/capabilities/metadata";
import { readMeta, themesFromKeywords, type WatchMeta } from "../../lib/watch-meta";
import { tmdbKeys } from "./key";

type Kind = "movie" | "tv";

/** TMDB takes a v3 API key as a parameter, or a v4 read token as a bearer header. */
export function tmdbAuth(key: string): { params: Record<string, string>; headers: Record<string, string> } {
  return key.startsWith("eyJ") ? { params: {}, headers: { Authorization: `Bearer ${key}` } } : { params: { api_key: key }, headers: {} };
}

interface TmdbResult {
  id?: number;
  poster_path?: string | null;
}

/** TMDB's search for a film or a show, with the year when one is known. */
async function search(kit: LookupKit, kind: Kind, title: string, year: number | undefined, key: string, maxBytes: number): Promise<TmdbResult[]> {
  const auth = tmdbAuth(key);
  const u = new URL(`https://api.themoviedb.org/3/search/${kind}`);
  u.searchParams.set("query", title);
  u.searchParams.set("include_adult", "false");
  if (year) u.searchParams.set(kind === "movie" ? "primary_release_year" : "first_air_date_year", String(year));
  for (const [k, v] of Object.entries(auth.params)) u.searchParams.set(k, v);
  return (await kit.json<{ results?: TmdbResult[] }>(u, { headers: auth.headers, maxBytes })).results ?? [];
}

/** A film's or show's poster address, or null. */
export async function tmdbPoster(kit: LookupKit, kind: Kind, title: string, year: number | undefined, key: string): Promise<string | null> {
  const path = (await search(kit, kind, title, year, key, 512 * 1024)).find((r) => typeof r.poster_path === "string" && /^\/[\w.-]+$/.test(r.poster_path))?.poster_path;
  return path ? `https://image.tmdb.org/t/p/w780${path}` : null;
}

export interface TmdbDetails {
  genres?: Array<{ name?: string }>;
  runtime?: number | null;
  episode_run_time?: number[];
  release_date?: string;
  first_air_date?: string;
  keywords?: { keywords?: Array<{ name?: string }>; results?: Array<{ name?: string }> };
}

const yearOf = (date: unknown): number | undefined => {
  const y = typeof date === "string" ? Number(/^(\d{4})/.exec(date)?.[1]) : NaN;
  return Number.isInteger(y) && y >= 1800 && y <= 2200 ? y : undefined;
};

/** A film's or show's genres, running time (a show's: one episode), year and seasons. */
export function tmdbMeta(d: TmdbDetails): WatchMeta {
  const minutes = typeof d.runtime === "number" && d.runtime > 0 ? d.runtime : d.episode_run_time?.find((n) => typeof n === "number" && n > 0);
  const keywords = [...(d.keywords?.keywords ?? []), ...(d.keywords?.results ?? [])].map((k) => k.name);
  return readMeta({
    year: yearOf(d.release_date ?? d.first_air_date),
    minutes: minutes ? Math.round(minutes) : undefined,
    genres: (d.genres ?? []).map((g) => g.name),
    themes: themesFromKeywords(keywords),
  });
}

/** The details of the first result, keywords included, or null when the search finds nothing. */
export async function tmdbDetails(kit: LookupKit, kind: Kind, title: string, year: number | undefined, key: string): Promise<TmdbDetails | null> {
  const id = (await search(kit, kind, title, year, key, 1024 * 1024)).find((r) => Number.isInteger(r.id) && (r.id as number) > 0)?.id;
  if (!id) return null;
  const auth = tmdbAuth(key);
  const u = new URL(`https://api.themoviedb.org/3/${kind}/${id}`);
  u.searchParams.set("append_to_response", "keywords");
  for (const [k, v] of Object.entries(auth.params)) u.searchParams.set(k, v);
  return kit.json<TmdbDetails>(u, { headers: auth.headers, maxBytes: 1024 * 1024 });
}

const ready = async () => !!(await tmdbKeys.key().catch(() => null));

/** A lookup with the owner's key; null without one. A key TMDB turns away is noted, so lookups stop until it's replaced. */
async function withKey<T>(run: (key: string) => Promise<T | null>): Promise<T | null> {
  const key = await tmdbKeys.key();
  if (!key) return null;
  try {
    return await run(key);
  } catch (error) {
    if (error instanceof ArtFetchError && error.reason === "http" && /^40[13]$/.test(error.message)) await tmdbKeys.refused().catch(() => undefined);
    throw error;
  }
}

export const art: ArtImplementation = {
  ready,
  image: (q, kit) =>
    withKey((key) => {
      if ("film" in q) return tmdbPoster(kit, "movie", q.film.title, q.film.year, key);
      if ("show" in q) return tmdbPoster(kit, "tv", q.show.title, q.show.year, key);
      return Promise.resolve(null);
    }),
};

export const metadata: MetadataImplementation = {
  ready,
  about: (q, kit) =>
    q.kind === "book"
      ? Promise.resolve(null)
      : withKey(async (key) => {
          const d = await tmdbDetails(kit, q.kind === "film" ? "movie" : "tv", q.title, q.year, key);
          return d ? tmdbMeta(d) : null;
        }),
};
