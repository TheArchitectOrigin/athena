/**
 * The genres capability: an artist's genres by name, from a service with no account, for Music's genre radar.
 *
 * A source provides it by listing `genres` under capabilities in its manifest (GenresMeta: how often it may be asked)
 * and implementing GenresImplementation in its server module. netlify/lib/music-genres.ts asks a connected account's
 * own catalogue first (a source server's `genres`), then these, lowest manifest `order` first. Only the artist's name
 * is sent. Pure: shared with the manifests.
 */
import type { LookupKit } from "./art";

/** What a manifest says under capabilities.genres. */
export interface GenresMeta {
  /** The least time between two requests, in ms, when the service asks for one. */
  gapMs?: number;
}

export interface GenresImplementation {
  /** The artist's genres, strongest first, lower case. Null when it has no such artist. Throws when it can't be reached. */
  artist(name: string, kit: LookupKit): Promise<string[] | null>;
}

/** What's wrong with a manifest's capabilities.genres, in words; empty when it's right. */
export function genresMetaProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["capabilities.genres: {} or { gapMs }"];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (k !== "gapMs") out.push(`capabilities.genres: unknown field ${k}`);
  if (o.gapMs !== undefined && (typeof o.gapMs !== "number" || !Number.isInteger(o.gapMs) || o.gapMs < 0)) out.push("capabilities.genres.gapMs: whole milliseconds");
  return out;
}
