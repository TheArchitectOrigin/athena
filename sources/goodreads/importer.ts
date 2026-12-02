// Goodreads' library export (My Books → Import and export → Export library), read on the device (lib/goodreads-csv.ts),
// for one of the owner's Goodreads accounts. A finished book is a read entry on the day it was finished, a to-read one
// saved on the day it was added; every book goes into Watch & read with its stars.
import { ImportInputError, readDays, type Importer } from "../../lib/capabilities/importer";
import type { WatchReadInput } from "../../lib/capabilities/library";
import { goodreadsEntries, goodreadsUrl } from "../../lib/day-imports";
import { groupBooksByDay, parseLibrary, type DayBook, type LibraryDay } from "../../lib/goodreads-csv";

const fail = (m: string) => new ImportInputError(m);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export const goodreadsImporter: Importer<LibraryDay> = {
  source: "goodreads",
  sniff: (name, head) => (/goodreads_library_export/i.test(name) ? 1 : /Book Id,Title,Author/i.test(head) ? 0.9 : 0),
  async parse(files) {
    const p = parseLibrary(files[0]?.text ?? "");
    return { days: groupBooksByDay(p.books), items: p.books.length };
  },
  read: (raw) =>
    readDays<LibraryDay>(
      raw,
      (o, day) => {
        const books = o.books;
        if (!Array.isArray(books) || !books.length) throw fail(`days: ${day} has no books`);
        return {
          d: {
            day,
            books: books.map((b): DayBook => {
              const x = (b ?? {}) as Record<string, unknown>;
              if (typeof x.id !== "string" || !/^\d{1,12}$/.test(x.id)) throw fail(`days: ${day} has a book without a Goodreads id`);
              const title = str(x.title, 300);
              if (!title) throw fail(`days: ${day} has a book without a title`);
              const rating = typeof x.rating === "number" && Number.isInteger(x.rating) && x.rating >= 1 && x.rating <= 5 ? x.rating : 0;
              return { id: x.id, title, author: str(x.author, 120), rating: x.want === true ? 0 : rating, ...(x.want === true ? { want: true } : {}) };
            }),
          },
          n: books.length,
        };
      },
      { days: 200, items: 1000 },
    ),
  emit: (d) => ({
    entries: goodreadsEntries(d),
    // Finished on its day, to-read as up next.
    library: d.books.map(
      (b): WatchReadInput => ({
        kind: "book",
        title: b.title,
        maker: b.author || undefined,
        status: b.want ? "queued" : "done",
        rating: b.rating || undefined,
        at: d.day,
        url: goodreadsUrl(b.id),
        external_id: `book:${b.id}`,
        source: "goodreads",
      }),
    ),
  }),
};
