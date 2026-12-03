// Bear's Markdown and TextBundle export as notes (./importer.ts), on made-up notes.
// Run: npx tsx --test sources/bear/bear.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importFile, importLink } from "#lib/notes-import";
import { bearTags, parseBear, sniffBear } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");

test("notes titled by their heading, Bear's tags, and [[links]] by title", () => {
  const p = parseBear(
    [
      { path: "Bear/Garden plan.md", text: "# Garden plan\nBeans and #garden/veg and #seed swap#.\nSee [[Seed list]] and [[Seed list/Peas|the peas]].", modified: "2025-02-01T10:00:00Z" },
      { path: "Bear/Seeds.textbundle/text.markdown", text: "# Seed list\n![](assets/photo.jpg)\nPeas. #garden" },
      { path: "Bear/Seeds.textbundle/assets/photo.jpg", text: "" },
      { path: "Bear/Seeds.textbundle/info.json", text: "{}" },
      { path: "Bear/Empty.md", text: "\n" },
    ],
    now,
  );
  const plan = p.notes.find((n) => n.title === "Garden plan")!;
  assert.deepEqual(plan.tags, ["seed-swap", "garden/veg"]);
  assert.equal(plan.body, `Beans and #garden/veg and #seed swap#.\nSee ${importLink("Seed list", "Seeds.md")} and ${importLink("the peas", "Seeds.md")}.`);
  assert.equal(plan.created, "2025-02-01T10:00:00.000Z");
  const seeds = p.notes.find((n) => n.title === "Seed list")!;
  assert.equal(seeds.key, "Seeds.md");
  assert.equal(seeds.body, `${importFile("photo.jpg", "Seeds.textbundle/assets/photo.jpg")}\nPeas. #garden`);
  assert.deepEqual(seeds.files, ["Seeds.textbundle/assets/photo.jpg"]);
  assert.deepEqual(p.left, { attachments: 0, databases: 0, empty: 1, cut: 0, deep: 0, trashed: 0, locked: 0 });
});

test("tags: spaced ones need their closing #, headings and code aren't tags", () => {
  assert.deepEqual(bearTags("# Heading\n#work/clients and #two words# and `#code` and #3"), ["two-words", "work/clients"]);
  assert.ok(sniffBear("Bear Notes.zip", "") > 0.5);
  assert.equal(sniffBear("vault.zip", ""), 0);
});
