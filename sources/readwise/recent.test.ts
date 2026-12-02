// Readwise's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake } from "../../netlify/lib/connectors/recent-test-kit";
import { readwiseRecent } from "./recent";

test("Readwise: added since the cursor names the days, each day is read whole, counts only, never a highlight's words", async () => {
  const acct = fake((_n, a) =>
    a.by === "added"
      ? { items: [{ title: "The Wager", highlights_count: 2 }], days: ["2026-11-09", "2026-11-12"] }
      : a.date === "2026-11-09"
        ? { items: [{ title: "The Wager", author: "David Grann", source: "Kindle", link: "https://readwise.io/bookreview/1", highlights_count: 3, highlights: [{ text: "A private sentence", note: "my note" }] }] }
        : { items: [{ title: "An Essay", source: "Reader", highlights_count: 1 }] },
  );
  const r = await all(readwiseRecent, acct)[0].read(Date.parse("2026-11-12T10:00:00Z"), ctx());
  assert.deepEqual(acct.calls.map((c) => c.args), [{ by: "added", after: "2026-11-12T10:00:00.000Z", text: false }, { date: "2026-11-09", text: false }, { date: "2026-11-12", text: false }]);
  assert.deepEqual(r.entries, [
    { date: "2026-11-09", entry: { kind: "highlight", source: "readwise", external_id: "2026-11-09:https://readwise.io/bookreview/1", title: "The Wager", subtitle: "David Grann", count: 3, note: "Kindle", url: "https://readwise.io/bookreview/1", group: "The Wager" } },
    { date: "2026-11-12", entry: { kind: "highlight", source: "readwise", external_id: "2026-11-12:an essay", title: "An Essay", note: "Reader", group: "An Essay" } },
  ]);
  assert.ok(!JSON.stringify(r).includes("private sentence") && !JSON.stringify(r).includes("my note"));
});
