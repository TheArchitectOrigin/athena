// Notion's "Markdown & CSV" export as notes (./importer.ts), on a made-up workspace.
// Run: npx tsx --test sources/notion/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importFile, importLink } from "#lib/notes-import";
import { notionId, notionName, parseNotion, sniffNotion } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");
const A = "0123456789abcdef0123456789abcdef";
const B = "fedcba9876543210fedcba9876543210";
const C = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const D = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const R1 = "cccccccccccccccccccccccccccccccc";

const files = [
  { path: `Home ${A}.md`, text: `# Home\n\nWelcome. See [Reading list](Home%20${A}/Reading%20list%20${C}.md) and [Trip](Home%20${A}/Trip%20${B}.md).\n\n![](Home%20${A}/cover.png)` },
  { path: `Home ${A}/Trip ${B}.md`, text: `# Trip to the coast\n\nPack sun cream. Back to [Home](../Home%20${A}.md). Out: [site](https://example.com).` },
  { path: `Home ${A}/cover.png`, text: "" },
  { path: `Home ${A}/Reading list ${C}.csv`, text: "Name,Tags\nA book,fiction" },
  { path: `Home ${A}/Reading list ${C}_all.csv`, text: "Name,Tags\nA book,fiction" },
  { path: `Home ${A}/Reading list ${C}/A book ${R1}.md`, text: "# A book\n\nTags: fiction, to read\nCreated: March 2, 2024 9:15 AM\nAuthor: Sam Example\n\nLoved the ending." },
  { path: `Home ${A}/Reading list ${C}/Untitled ${D}.md`, text: "" },
];

test("a workspace: pages as notes keyed by their ids, folders without ids, links between pages", () => {
  const p = parseNotion(files, now);
  assert.deepEqual(p.notes.map((n) => n.key).sort(), [A, R1, B].sort());
  const home = p.notes.find((n) => n.key === A)!;
  assert.equal(home.title, "Home");
  assert.deepEqual(home.folder, []);
  assert.equal(home.body, `Welcome. See Reading list and ${importLink("Trip", B)}.\n\n${importFile("cover.png", `Home ${A}/cover.png`)}`);
  assert.deepEqual(home.files, [`Home ${A}/cover.png`]);
  const trip = p.notes.find((n) => n.key === B)!;
  assert.equal(trip.title, "Trip to the coast");
  assert.deepEqual(trip.folder, ["Home"]);
  assert.equal(trip.body, `Pack sun cream. Back to ${importLink("Home", A)}. Out: [site](https://example.com).`);
  const book = p.notes.find((n) => n.key === R1)!;
  assert.deepEqual(book.folder, ["Home", "Reading list"]);
  assert.deepEqual(book.tags, ["fiction", "to-read"]);
  assert.equal(book.created, new Date("March 2, 2024 9:15 AM").toISOString());
  assert.equal(book.body, "- **Tags:** fiction, to read\n- **Created:** March 2, 2024 9:15 AM\n- **Author:** Sam Example\n\nLoved the ending.");
  assert.deepEqual(p.left, { attachments: 0, databases: 1, empty: 1, cut: 0, deep: 0, trashed: 0, locked: 0 });
});

test("a page that isn't in a database keeps a line that looks like a property", () => {
  const p = parseNotion([{ path: `Ideas ${A}.md`, text: "# Ideas\n\nNote: this is just a sentence." }], now);
  assert.equal(p.notes[0].body, "Note: this is just a sentence.");
  assert.deepEqual(p.notes[0].tags, []);
});

test("names, ids and telling an export apart", () => {
  assert.equal(notionName(`Reading list ${C}.md`), "Reading list");
  assert.equal(notionId(`Home ${A}/Trip ${B}.md`), B);
  assert.equal(notionId("Plain.md"), null);
  assert.ok(sniffNotion("Export-1234abcd-5678.zip", "") > 0.5);
  assert.equal(sniffNotion("vault.zip", "[[link]]"), 0);
});
