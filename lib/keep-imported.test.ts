// Run: npx tsx --test lib/keep-imported.test.ts
// keepImported with two imports' lines in one note: Goodreads' books and YouTube's sections.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepBooks, mergeBooks } from "../sources/goodreads/csv";
import { mergeDay } from "../sources/youtube/takeout";
import { keepImported } from "./keep-imported";

test("keepImported: a Life log rewrite keeps the import's books and YouTube's sections", () => {
  let note = mergeBooks("## Watched\n- A film", [{ id: "90000458", title: "Salt Meridian", author: "Corin Ashdale", rating: 5 }]).body;
  note = mergeDay(note, [{ id: "aaaaaaaaaa1", title: "Trailer", channel: "Studio", count: 2, music: false }]).body;
  // The run writes the day again, with its own Read line for the same book and one for another.
  const run = "## Watched\n- A film\n- Another film\n\n## Read\n- [Salt Meridian](https://www.goodreads.com/review/show/1) · Corin Ashdale\n- [Halls of Tide](https://www.goodreads.com/review/show/2) · Imogen Clay";
  const saved = keepImported(note, run);
  assert.equal(
    saved,
    "## Watched\n- A film\n- Another film\n\n## Read\n- [Salt Meridian](https://www.goodreads.com/book/show/90000458) · Corin Ashdale · ★★★★★\n- [Halls of Tide](https://www.goodreads.com/review/show/2) · Imogen Clay\n\n## Watched on YouTube\n- [Trailer](https://www.youtube.com/watch?v=aaaaaaaaaa1) · Studio · 2 times"
  );
  // A run with no Read section at all: the import's books come back under Read.
  assert.equal(keepBooks(note, "## Watched\n- A film"), "## Watched\n- A film\n\n## Read\n- [Salt Meridian](https://www.goodreads.com/book/show/90000458) · Corin Ashdale · ★★★★★");
  // Saving again keeps it stable.
  assert.equal(keepImported(saved, run), saved);
  // A note no import touched is saved as the run wrote it.
  assert.equal(keepImported("## Read\n- [X](https://www.goodreads.com/review/show/3)", run), run);
});
