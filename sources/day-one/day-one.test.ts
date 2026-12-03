// Day One's JSON export as notes (./importer.ts), on a made-up journal.
// Run: npx tsx --test sources/day-one/day-one.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDayOne, sniffDayOne } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");
const journal = {
  metadata: { version: "1.0" },
  entries: [
    { uuid: "A1B2C3", creationDate: "2024-03-02T09:15:30Z", text: "# A walk by the sea\\.\n![](dayone-moment://F00D)\nCold but bright\\. Saw seals\\!", tags: ["walks", "coast"], photos: [{ identifier: "F00D" }] },
    { uuid: "D4E5F6", creationDate: "2024-03-03T21:00:00Z", text: "Quiet day.", tags: [] },
    { uuid: "EMPTY1", creationDate: "2024-03-04T08:00:00Z", text: "![](dayone-moment://BEEF)", photos: [{ identifier: "BEEF" }] },
  ],
};

test("entries: dated notes in their journal's folder, titled by their first line, media left behind", () => {
  const p = parseDayOne([{ path: "Journal.json", text: JSON.stringify(journal) }, { path: "photos/abc.jpeg", text: "" }], now);
  assert.deepEqual(
    p.notes.map((n) => [n.key, n.title, n.body, n.folder, n.tags, n.created]),
    [
      ["A1B2C3", "A walk by the sea.", "Cold but bright\\. Saw seals\\!", ["Journal"], ["walks", "coast"], "2024-03-02T09:15:30.000Z"],
      ["D4E5F6", "Quiet day.", "", ["Journal"], [], "2024-03-03T21:00:00.000Z"],
    ],
  );
  assert.deepEqual(p.left, { attachments: 2, databases: 0, empty: 1, cut: 0, deep: 0, trashed: 0, locked: 0 });
});

test("tells a Day One export apart", () => {
  assert.ok(sniffDayOne("Export-Day One.zip", "") > 0.5);
  assert.ok(sniffDayOne("Journal.json", '{"metadata":{},"entries":[{"creationDate":"2024"}]}') > 0.5);
  assert.equal(sniffDayOne("vault.zip", ""), 0);
});
