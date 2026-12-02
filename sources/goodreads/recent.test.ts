// Goodreads' hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake, NOW } from "../../netlify/lib/connectors/recent-test-kit";
import { goodreadsRecent } from "./recent";

test("Goodreads: each shelf from the cursor; finished, started and want to read on the day noticed, with the library's id shape", async () => {
  const acct = fake((_n, a) => ({
    books:
      a.shelf === "read"
        ? [{ title: "The Wager", author: "David Grann", rating: "4/5", link: "https://www.goodreads.com/review/show/555", noticed_on: "2026-11-12" }]
        : a.shelf === "currently-reading"
          ? [{ title: "Orbital", author: "Samantha Harvey", link: "https://www.goodreads.com/review/show/556", noticed_on: "2026-11-11" }]
          : [{ title: "Intermezzo", link: "https://www.goodreads.com/review/show/557", noticed_on: "2026-11-12" }, { title: "No link, no entry", noticed_on: "2026-11-12" }],
  }));
  const since = Date.parse("2026-11-12T12:00:00Z");
  const r = await all(goodreadsRecent, acct)[0].read(since, ctx());
  assert.deepEqual(acct.calls.map((c) => [c.args.shelf, c.args.after]), [["read", "2026-11-12T12:00:00.000Z"], ["currently-reading", "2026-11-12T12:00:00.000Z"], ["to-read", "2026-11-12T12:00:00.000Z"]]);
  assert.deepEqual(r.entries, [
    { date: "2026-11-12", entry: { kind: "read", source: "goodreads", external_id: "book:r555", title: "The Wager", subtitle: "David Grann", url: "https://www.goodreads.com/review/show/555", rating: 4, note: "finished" } },
    { date: "2026-11-11", entry: { kind: "read", source: "goodreads", external_id: "started:r556", title: "Orbital", subtitle: "Samantha Harvey", url: "https://www.goodreads.com/review/show/556", note: "started" } },
    { date: "2026-11-12", entry: { kind: "saved", source: "goodreads", external_id: "want:r557", title: "Intermezzo", url: "https://www.goodreads.com/review/show/557", note: "want to read" } },
  ]);
  assert.deepEqual(r.watchRead!.map((w) => [w.title, w.kind, w.status]), [["The Wager", "book", "done"], ["Orbital", "book", "reading"], ["Intermezzo", "book", "queued"]]);
  assert.equal(r.newest, NOW, "the cursor moves to the check's own time");
});
