// A Goodreads library day as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import type { LibraryDay } from "../../lib/goodreads-csv";

export const GOODREADS_SOURCE = "goodreads";

export const goodreadsUrl = (id: string) => `https://www.goodreads.com/book/show/${id}`;

export const goodreadsId = (bookId: string, want: boolean) => `${want ? "want" : "book"}:${bookId}`;

export function goodreadsEntries(d: LibraryDay): EntryInput[] {
  return d.books.map((b) => ({
    kind: b.want ? "saved" : "read",
    source: GOODREADS_SOURCE,
    external_id: goodreadsId(b.id, !!b.want),
    title: b.title,
    ...(b.author ? { subtitle: b.author } : {}),
    url: goodreadsUrl(b.id),
    ...(b.rating && !b.want ? { rating: b.rating } : {}),
    note: b.want ? "want to read" : "finished",
  }));
}
