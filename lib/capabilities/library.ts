/**
 * The `library` capability: films, shows, books and videos for Watch & read (reading_items), one item per title,
 * with the owner's rating as stars. The contract is WatchReadInput, written by lib/watch-read-sync.ts.
 *
 * What a source says about its titles sits in its manifest (LibraryMeta), so the sync names no provider:
 *  - kinds: what it sends (film, tv, book, video).
 *  - outOf: its rating scale, 5 (the default) or 10 (Trakt, Plex, Jellyfin).
 *  - links: how to read the source's own id for a title from its link, and the link to the title itself.
 *  - writes: other source values it sends ("kindle", "audible" for the Amazon export).
 *
 * An item is matched by any of its keys, then by kind, title and year, so two sources logging the same film make one
 * item. A source with its own id for a title says so in `external_id` and the year: an import and an account then
 * match without the title fold (lib/watch-read-sync.ts keeps the fold for rows written before).
 *
 * Pure: types and checks, no I/O.
 */
import type { ReadingStatus } from "../watch-read";
import { READING_STATUSES } from "../watch-read";

/** What a collection run's athena_watch_read may send. */
export const SYNC_KINDS = ["film", "tv", "book"] as const;
/** Plus what only a history load sends: YouTube's liked and saved videos. */
export const WATCH_READ_KINDS = [...SYNC_KINDS, "video"] as const;
export type SyncKind = (typeof WATCH_READ_KINDS)[number];

export interface WatchReadInput {
  kind: SyncKind;
  title: string;
  /** Director or author. A show's is dropped (Watch & read has no "by" for shows). */
  maker?: string;
  year?: number;
  status: ReadingStatus;
  /** As the source gives it: a number on its own scale (LibraryMeta.outOf), or its text ("★★★★½", "8/10", "4/5"). */
  rating?: number | string;
  /** When it was watched, finished or rated: YYYY-MM-DD or ISO. Decides which rating is newer. Default now. */
  at?: string;
  url?: string;
  external_id?: string;
  /** The source's storage key, or one of its `writes`. */
  source: string;
  /** The playlist it was saved to, by name (YouTube). Added to the item's playlists. */
  list?: string;
  /** Running time in minutes, and genres, when the source gives them. They fill gaps only (lib/watch-meta.ts). */
  minutes?: number;
  genres?: string[];
}

export interface LibraryLinks {
  /** Hosts its links are on, without "www." or "m.". */
  hosts: string[];
  /** The source's own id for the title, from the link's path parts: the film, show or book, not a diary page or episode. */
  key(parts: string[]): string | undefined;
  /** The link to the title itself, when the source's link is to a part of it (an episode's link to its show's). */
  title?(url: string): string;
}

export interface LibraryMeta {
  kinds?: SyncKind[];
  /** Its rating scale: 5 (the default) or 10. */
  outOf?: 5 | 10;
  links?: LibraryLinks;
  /** What Something to watch tonight calls its queued titles (lib/watch-tonight.ts). */
  watchlist?: string;
  /** Other source values it sends, with their names. */
  writes?: Record<string, string>;
}

/** A rating as stars, 0.5 to 5 in halves; undefined for none (0, empty or unreadable). Text says its own scale ("8/10"). */
export function stars(raw: number | string | undefined | null, scale: 5 | 10 = 5): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  let n: number;
  let outOf: number = scale;
  if (typeof raw === "number") n = raw;
  else {
    const s = raw.trim();
    const glyphs = (s.match(/★/g) ?? []).length + (/½/.test(s) ? 0.5 : 0);
    const frac = /(\d+(?:\.\d+)?)\s*\/\s*(10|5)\b/.exec(s);
    if (frac) {
      n = Number(frac[1]);
      outOf = Number(frac[2]);
    } else if (glyphs) {
      n = glyphs;
      outOf = 5;
    } else n = /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  if (!Number.isFinite(n) || n <= 0 || n > outOf) return undefined;
  const st = Math.round((outOf === 10 ? n / 2 : n) * 2) / 2;
  return st >= 0.5 ? Math.min(5, st) : undefined;
}

/** What's wrong with one title, in words for a test or a log; empty when it fits. */
export function libraryProblems(w: WatchReadInput, allowed: { sources: readonly string[]; kinds?: readonly SyncKind[] }): string[] {
  const out: string[] = [];
  if (!(WATCH_READ_KINDS as readonly string[]).includes(w.kind)) out.push(`kind ${w.kind} isn't film, tv, book or video`);
  else if (allowed.kinds && !allowed.kinds.includes(w.kind)) out.push(`kind ${w.kind} isn't one the manifest lists (${allowed.kinds.join(", ")})`);
  if (!allowed.sources.includes(w.source)) out.push(`source ${w.source} isn't the source's own (${allowed.sources.join(", ")})`);
  if (!(READING_STATUSES as readonly string[]).includes(w.status)) out.push(`status ${w.status} isn't queued, reading or done`);
  if (typeof w.title !== "string" || !w.title.trim()) out.push("title is empty");
  if (w.year !== undefined && !(Number.isInteger(w.year) && w.year >= 1800 && w.year <= 2200)) out.push(`year ${w.year} isn't a year`);
  if (w.at !== undefined && Number.isNaN(Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(w.at) ? `${w.at}T12:00:00Z` : w.at))) out.push("at isn't a day or time");
  if (w.url !== undefined && !/^https?:\/\//.test(w.url)) out.push("url isn't a web link");
  if (w.external_id !== undefined && (!w.external_id.trim() || w.external_id.length > 300)) out.push("external_id is empty or longer than 300");
  return out;
}

/** The source values a source sends: its storage key, then `writes`. */
export const librarySources = (storageKey: string, meta: Pick<LibraryMeta, "writes"> | undefined): string[] => [storageKey, ...Object.keys(meta?.writes ?? {})];
