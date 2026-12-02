// Goodreads' hourly check: `book:r<review id>` finished, `started:r<review id>`, `want:r<review id>`, on the book's
// noticed_on day (netlify/lib/connectors/activity-recent.ts).
import { readRating } from "../../lib/days";
import type { WatchReadInput } from "../../lib/watch-read-sync";
import { activity, allRows, clean, isoOf, stream, str, type Dated, type Row } from "../../netlify/lib/connectors/activity-recent";

const SHELF = { read: { kind: "read", prefix: "book", note: "finished", status: "done" }, "currently-reading": { kind: "read", prefix: "started", note: "started", status: "reading" }, "to-read": { kind: "saved", prefix: "want", note: "want to read", status: "queued" } } as const;
type Shelf = keyof typeof SHELF;

/** A shelf's books noticed since then: a read entry (finished or started) or a saved one (want to read), and the book for Watch & read. */
export function goodreadsRows(shelf: Shelf, rows: Row[]): { entries: Dated[]; watchRead: WatchReadInput[] } {
  const s = SHELF[shelf];
  const entries: Dated[] = [];
  const watchRead: WatchReadInput[] = [];
  for (const b of rows) {
    const date = str(b.noticed_on);
    const title = str(b.title);
    const link = str(b.link);
    const rid = link && /review\/show\/(\d+)/.exec(link)?.[1];
    if (!date || !title || !rid) continue;
    const rating = shelf === "read" ? readRating(b.rating, "goodreads") : undefined;
    entries.push({ date, entry: clean({ kind: s.kind, source: "goodreads", external_id: `${s.prefix}:r${rid}`, title, subtitle: str(b.author), url: link, rating, note: s.note }) });
    watchRead.push({ kind: "book", title, maker: str(b.author), status: s.status, ...(shelf === "read" && str(b.rating) ? { rating: str(b.rating) } : {}), at: date, url: link, source: "goodreads" });
  }
  return { entries, watchRead };
}

export const goodreadsRecent = activity({
  source: "goodreads",
  tools: ["list_books"],
  words: { saved: "book" },
  streams: (account) =>
    [
        stream("shelves", ["list_books"], async (since) => {
          const out = { entries: [] as Dated[], watchRead: [] as WatchReadInput[], read: 0 };
          for (const shelf of Object.keys(SHELF) as Shelf[]) {
            const { rows } = await allRows(account, "list_books", { shelf, after: isoOf(since), limit: 50 }, "books");
            const m = goodreadsRows(shelf, rows);
            out.entries.push(...m.entries);
            out.watchRead.push(...m.watchRead);
            out.read += rows.length;
          }
          return out;
        }),
      ],
});
