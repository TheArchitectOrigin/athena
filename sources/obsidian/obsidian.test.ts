// Obsidian's vault import (./importer.ts), on a made-up vault.
// Run: npx tsx --test sources/obsidian/obsidian.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importFile, importLink, renderLinks } from "#lib/notes-import";
import { parseObsidian, sniffObsidian } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");
const vault = [
  { path: "Garden/.obsidian/app.json", text: "{}" },
  { path: "Garden/.trash/Old.md", text: "Thrown away" },
  { path: "Garden/Home.md", text: "---\ntags: [index]\ncreated: 2024-02-01\n---\n# Home\nStart at [[Projects/Allotment|the allotment]] or [[Recipes]]. %%private%%\n![[photo.png]]\nSee [[Nowhere]] and [[Allotment#Beds]].", modified: "2025-01-01T09:00:00Z" },
  { path: "Garden/Projects/Allotment.md", text: "Beds and #veg/beans. A line ^block1\n[back](../Home.md)", modified: "2025-03-04T10:00:00Z" },
  { path: "Garden/Recipes.md", text: "" },
  { path: "Garden/A/B/C/D/Deep.md", text: "Very deep" },
  { path: "Garden/photo.png", text: "" },
];

test("a vault: notes in their folders, tags from front matter and text, links between notes", () => {
  const p = parseObsidian(vault, now);
  assert.deepEqual(p.notes.map((n) => n.key).sort(), ["A/B/C/D/Deep.md", "Home.md", "Projects/Allotment.md"]);
  const home = p.notes.find((n) => n.key === "Home.md")!;
  assert.equal(home.title, "Home");
  assert.deepEqual(home.folder, []);
  assert.deepEqual(home.tags, ["index"]);
  assert.equal(home.created, "2024-02-01T12:00:00.000Z");
  assert.equal(
    home.body,
    `Start at ${importLink("the allotment", "Projects/Allotment.md")} or Recipes. \n${importFile("photo.png", "photo.png")}\nSee Nowhere and ${importLink("Allotment › Beds", "Projects/Allotment.md")}.`,
  );
  const plot = p.notes.find((n) => n.key === "Projects/Allotment.md")!;
  assert.deepEqual(plot.folder, ["Projects"]);
  assert.deepEqual(plot.tags, ["veg/beans"]);
  assert.equal(plot.created, "2025-03-04T10:00:00.000Z");
  assert.equal(renderLinks(plot.body, (k) => (k === "Home.md" ? "11111111-1111-4111-8111-111111111111" : null)), "Beds and #veg/beans. A line\n[back](athena://note/11111111-1111-4111-8111-111111111111)");
  assert.deepEqual(p.notes.find((n) => n.key === "A/B/C/D/Deep.md")!.folder, ["A", "B", "C"]);
  // The photo is Home's to bring; nothing else in the vault stays behind.
  assert.deepEqual(home.files, ["photo.png"]);
  assert.equal(p.files, 1);
  assert.deepEqual(p.left, { attachments: 0, databases: 0, empty: 1, cut: 0, deep: 1, trashed: 0, locked: 0 });
  assert.equal(p.folders, 4);
  assert.equal(p.tags, 2);
});

test("tells a vault apart", () => {
  assert.ok(sniffObsidian("Obsidian Vault.zip", "") > 0.5);
  assert.ok(sniffObsidian("notes.zip", "Garden/.obsidian/app.json") > 0.5);
  assert.equal(sniffObsidian("orders.csv", "date,total"), 0);
});
