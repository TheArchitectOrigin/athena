/**
 * YouTube watch history from Google Takeout, into Days (./takeout.ts
 * has the parser; lib/day-imports.ts what a video becomes). Each video a day
 * is one Day entry (watched, or listened for YouTube Music), written through
 * importToDays (netlify/lib/connectors/day-import.ts).
 */
import { youtubeEntries } from "./entries";
import type { TakeoutDay } from "./takeout";
import { importToDays, type HistoryTarget } from "#netlify/lib/connectors/day-import";
import type { Provenance } from "#lib/provenance";

/** Per request: whole days only, at most this many. */
export const MAX_DAYS = 62;
export const MAX_VIDEOS = 4000;

export interface ImportResult {
  days_created: number;
  days_updated: number;
  /** Already had everything this batch had. */
  days_unchanged: number;
  /** You archived or deleted that day's note. */
  days_skipped: number;
  /** Videos the notes didn't have before (with repeats; not YouTube Music). */
  added: number;
  /** YouTube Music plays likewise. */
  added_tracks: number;
}

/** Write a batch of Takeout days as Day entries. Safe to repeat: the same days again change nothing. */
/** provenance: where the file came from (lib/provenance.ts); it's on what this adds. */
export async function importDays(target: HistoryTarget, days: TakeoutDay[], opts: { metrics: boolean; now?: Date; provenance?: Provenance | null }): Promise<ImportResult> {
  const r = await importToDays(target, days, youtubeEntries, {
    metric: opts.metrics ? target.metric : null,
    metricValue: (d) => d.videos.filter((v) => !v.music).reduce((n, v) => n + v.count, 0),
    from: "youtube-takeout",
    now: opts.now,
    provenance: opts.provenance,
  });
  const { outcomes, ...days_ } = r;
  const added = outcomes.filter((o) => o.action === "created");
  return {
    ...days_,
    added: added.filter((o) => o.entry.source === "youtube").reduce((n, o) => n + (o.entry.count ?? 1), 0),
    added_tracks: added.filter((o) => o.entry.source === "youtube_music").reduce((n, o) => n + (o.entry.count ?? 1), 0),
  };
}
