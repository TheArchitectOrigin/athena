// Day One's JSON export as notes (./importer.ts), on a made-up journal.
// Run: npx tsx --test sources/day-one/day-one.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importFile } from "#lib/notes-import";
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

test("with its media: photos and PDFs come with their entry, a line where each was shown; videos stay behind", () => {
  const entry = { uuid: "M1", creationDate: "2024-05-01T08:00:00Z", text: "Market day\n![](dayone-moment://P1)\nBought plums.", photos: [{ identifier: "P1", md5: "aa11", type: "jpeg" }, { identifier: "P2", md5: "bb22", type: "heic" }], pdfAttachments: [{ identifier: "D1", md5: "cc33" }], videos: [{ identifier: "V1" }] };
  const p = parseDayOne(
    [
      { path: "Export/Journal.json", text: JSON.stringify({ entries: [entry] }) },
      { path: "Export/photos/aa11.jpeg", text: "" },
      { path: "Export/photos/bb22.heic", text: "" },
      { path: "Export/pdfs/cc33.pdf", text: "" },
    ],
    now,
  );
  const [n] = p.notes;
  assert.equal(n.body, `${importFile("aa11.jpeg", "photos/aa11.jpeg")}\nBought plums.`);
  assert.deepEqual(n.files, ["photos/aa11.jpeg", "photos/bb22.heic", "pdfs/cc33.pdf"]);
  assert.equal(p.files, 3);
  assert.equal(p.left.attachments, 1);
});

test("tells a Day One export apart", () => {
  assert.ok(sniffDayOne("Export-Day One.zip", "") > 0.5);
  assert.ok(sniffDayOne("Journal.json", '{"metadata":{},"entries":[{"creationDate":"2024"}]}') > 0.5);
  assert.equal(sniffDayOne("vault.zip", ""), 0);
});
