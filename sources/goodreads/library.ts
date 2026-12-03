/**
 * Goodreads' "Export library" CSV, into Days (./csv.ts has the
 * parser; lib/day-imports.ts what a book becomes).
 *
 * The app parses the file on the device and sends the books by day, in
 * batches. A finished book is a read entry on the day it was finished; a
 * to-read book is a saved entry on the day it was added. Every book also
 * goes into Watch & read with its stars.
 */
import { updateConnectorSecrets, type Connector } from "#lib/connectors";
import { bookKey, type LibraryDay } from "./csv";
import { goodreadsEntries } from "./entries";
import { historyTarget, importToDays, type FoldResult, type HistoryTarget } from "#netlify/lib/connectors/day-import";
import { syncWatchRead } from "#lib/watch-read-sync";
import type { Provenance } from "#lib/provenance";

export const MAX_DAYS = 200;
export const MAX_BOOKS = 1000;
/** What the import fills (before the account suffix); the Life log's own name for it. */
export const BOOKS_METRIC = "books_finished_day";

/** The same Life log as YouTube's import, with the books metric. */
export async function libraryTarget(account: Connector): Promise<HistoryTarget> {
  const t = await historyTarget(account);
  return { ...t, metric: t.metric.replace(/^videos_watched_day/, BOOKS_METRIC) };
}


/** The request's days, checked: real dates, Goodreads ids, sensible sizes. */
export interface LibraryResult extends FoldResult {
  /** Books Days didn't have before. */
  added: number;
  /** Of those, to-read books (under Liked and saved). */
  added_to_read: number;
  /** Books put in Watch & read, and ones there already that were filled in or re-rated. */
  watch_read: { created: number; updated: number };
}

/** Write a batch of days as Day entries, and every book into Watch & read. Safe to repeat. */
/** provenance: where the file came from (lib/provenance.ts); it's on what this adds. */
export async function importBooks(target: HistoryTarget, days: LibraryDay[], opts: { metrics: boolean; now?: Date; provenance?: Provenance | null }): Promise<LibraryResult> {
  const { outcomes, ...r } = await importToDays(target, days, goodreadsEntries, {
    metric: opts.metrics ? target.metric : null,
    metricValue: (d) => d.books.filter((b) => !b.want).length,
    from: "goodreads-library",
    now: opts.now,
    provenance: opts.provenance,
  });
  const created = outcomes.filter((o) => o.action === "created");
  const added = created.length;
  const addedToRead = created.filter((o) => o.entry.kind === "saved").length;
  // Every book also lands in Watch & read with its stars: finished on its day, to-read as up next.
  const synced = await syncWatchRead(
    days.flatMap((d) =>
      d.books.map((b) => ({
        kind: "book" as const,
        title: b.title,
        maker: b.author || undefined,
        status: b.want ? ("queued" as const) : ("done" as const),
        rating: b.rating || undefined,
        at: d.day,
        url: `https://www.goodreads.com/book/show/${b.id}`,
        external_id: `book:${b.id}`,
        source: "goodreads" as const,
      })),
    ),
    { collection: target.source, now: opts.now, provenance: opts.provenance },
  );
  const watch_read = { created: synced.filter((x) => x.action === "created").length, updated: synced.filter((x) => x.action === "updated").length };
  return { ...r, added, added_to_read: addedToRead, watch_read };
}

/** At most this many titles remembered per account. */
const MAX_REMEMBERED = 20_000;

/**
 * The books the import put in the Life log, by title key → day, kept sealed
 * with the account's other memory (./adapter.ts `goodreadsImported`
 * for finished books, `goodreadsWanted` for to-read). The Life log's shelf
 * tool leaves these out of those shelves, so a run doesn't log a book again
 * on the day it first notices it.
 */
export async function rememberImportedBooks(connectorId: string, days: LibraryDay[]): Promise<void> {
  await updateConnectorSecrets(connectorId, (s) => {
    const w = s as { goodreadsImported?: Record<string, string>; goodreadsWanted?: Record<string, string> };
    const read = { ...w.goodreadsImported };
    const want = { ...w.goodreadsWanted };
    for (const d of days) for (const b of d.books) (b.want ? want : read)[bookKey(b.title)] = d.day;
    const cap = (m: Record<string, string>) => {
      const keys = Object.keys(m);
      return keys.length > MAX_REMEMBERED ? Object.fromEntries(keys.slice(-MAX_REMEMBERED).map((k) => [k, m[k]])) : m;
    };
    w.goodreadsImported = cap(read);
    w.goodreadsWanted = cap(want);
  });
}
