// Open Library: covers by ISBN or title, a book's details, and the art and metadata contracts on made-up answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { artContract } from "../../lib/capabilities/art.test-kit";
import { metadataContract } from "../../lib/capabilities/metadata.test-kit";
import { art, coverOf, metadata, openLibraryMeta } from "./lookups";
import manifest from "./manifest";

test("Open Library: the book that is this one, never a summary of it", () => {
  assert.deepEqual(openLibraryMeta([{ title: "A Summary of The Wager" }, { title: "The Wager: A Tale of Shipwreck, Mutiny and Murder", first_publish_year: 2023, number_of_pages_median: 352, subject: ["History", "Shipwrecks"] }], "The Wager"), { year: 2023, pages: 352, genres: ["History"] });
  assert.equal(openLibraryMeta([{ title: "Something else" }], "The Wager"), null);
  assert.equal(coverOf([{ title: "A Summary of The Wager", cover_i: 1 }, { title: "The Wager", cover_i: 2 }], "the wager"), "https://covers.openlibrary.org/b/id/2-L.jpg");
});

const answer = (u: URL) => {
  if (u.pathname !== "/search.json") return null;
  return u.searchParams.get("q")?.startsWith("The Wager")
    ? { docs: [{ title: "The Wager", cover_i: 12345, first_publish_year: 2023, number_of_pages_median: 352, subject: ["History"] }] }
    : { docs: [] };
};

artContract("Open Library", {
  manifest,
  implementation: art,
  answer,
  cases: [
    { query: { isbn: "978-0-385-53426-0" }, expect: "https://covers.openlibrary.org/b/isbn/9780385534260-L.jpg?default=false" },
    { query: { book: { title: "The Wager", author: "David Grann" } }, expect: "https://covers.openlibrary.org/b/id/12345-L.jpg" },
    { query: { book: { title: "Not A Real Book" } }, expect: null },
  ],
});

metadataContract("Open Library", {
  manifest,
  implementation: metadata,
  answer,
  cases: [
    { query: { kind: "book", title: "The Wager", author: "David Grann" }, expect: { year: 2023, pages: 352, genres: ["History"] } },
    { query: { kind: "book", title: "Not A Real Book" }, expect: null },
  ],
});
