// Open Library's lookups (lib/capabilities/art.ts, metadata.ts): a cover by ISBN or title, and a book's first year,
// pages and subjects. One search serves both.
import { isbnOf, type ArtImplementation, type LookupKit } from "../../lib/capabilities/art";
import type { MetadataImplementation } from "../../lib/capabilities/metadata";
import { bookGenres, readMeta, type WatchMeta } from "../../lib/watch-meta";

export interface OpenLibraryDoc {
  title?: string;
  cover_i?: number;
  first_publish_year?: number;
  number_of_pages_median?: number;
  subject?: string[];
}

/** Open Library's search for a title (and author), with the fields asked for. A plain query finds covers the structured title search misses. */
async function search(kit: LookupKit, title: string, author: string | undefined, fields: string, maxBytes: number): Promise<OpenLibraryDoc[]> {
  const u = new URL("https://openlibrary.org/search.json");
  u.searchParams.set("q", [title, author].filter(Boolean).join(" "));
  u.searchParams.set("limit", "5");
  u.searchParams.set("fields", fields);
  return (await kit.json<{ docs?: OpenLibraryDoc[] }>(u, { maxBytes })).docs ?? [];
}

/** A title compared loosely: case, accents, punctuation and a leading "The" don't count. */
const titleKey = (t: string) =>
  t
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(the|a|an) /, "");

/** As titleKey, with a subtitle or series cut off: "The Wager: A Tale of…" is The Wager. */
const bareKey = (t: string) =>
  t
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s*[:(\[].*$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(the|a|an) /, "");

/** The cover of the first result whose title is this one, so "A Summary of The Wager" never wins over The Wager. */
export function coverOf(docs: OpenLibraryDoc[], title: string): string | null {
  const want = titleKey(title);
  const doc = docs.find((d) => Number.isInteger(d.cover_i) && (d.cover_i as number) > 0 && typeof d.title === "string" && titleKey(d.title) === want);
  return doc ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null;
}

/** The first result that is this book (same title, subtitles and series aside), as meta. Null: none is. */
export function openLibraryMeta(docs: OpenLibraryDoc[] | undefined, title: string): WatchMeta | null {
  const want = bareKey(title);
  const doc = (docs ?? []).find((d) => typeof d.title === "string" && bareKey(d.title) === want);
  if (!doc) return null;
  return readMeta({ year: doc.first_publish_year, pages: doc.number_of_pages_median, genres: bookGenres(doc.subject) });
}

export const art: ArtImplementation = {
  async image(q, kit) {
    if ("isbn" in q) {
      const isbn = isbnOf(q.isbn);
      return isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false` : null;
    }
    if (!("book" in q)) return null;
    return coverOf(await search(kit, q.book.title, q.book.author, "cover_i,title", 512 * 1024), q.book.title);
  },
};

export const metadata: MetadataImplementation = {
  async about(q, kit) {
    if (q.kind !== "book") return null;
    return openLibraryMeta(await search(kit, q.title, q.author, "title,first_publish_year,number_of_pages_median,subject", 1024 * 1024), q.title);
  },
};
