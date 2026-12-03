// Apple Notes' exports as notes (./importer.ts), on made-up notes.
// Run: npx tsx --test sources/apple-notes/apple-notes.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAppleNotes, sniffAppleNotes } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");

test("Markdown exported on a Mac: the title from the file, its heading not repeated, #tags kept", () => {
  const p = parseAppleNotes(
    [
      { path: "Archive/Shopping.md", text: "# Shopping\n\n- [ ] Eggs\n- [x] Bread #home", modified: "2025-05-01T08:00:00Z" },
      { path: "Archive/Attachments/IMG_0001.jpeg", text: "" },
      { path: "Archive/Untitled 2.md", text: "Call the garage\nAbout the MOT." },
    ],
    now,
  );
  const shop = p.notes.find((n) => n.title === "Shopping")!;
  assert.equal(shop.body, "- [ ] Eggs\n- [x] Bread #home");
  assert.deepEqual(shop.tags, ["home"]);
  assert.deepEqual(shop.folder, []);
  assert.equal(shop.created, "2025-05-01T08:00:00.000Z");
  const garage = p.notes.find((n) => n.key === "Untitled 2.md")!;
  assert.equal(garage.title, "Call the garage");
  assert.equal(garage.body, "About the MOT.");
  assert.equal(p.left.attachments, 1);
});

test("the iCloud copy: text files in folders, Notes' own folder at the top, a note's own folder folded away", () => {
  const p = parseAppleNotes(
    [
      { path: "iCloud Notes/Notes/Ideas.txt", text: "Ideas\nA shed with a green roof." },
      { path: "iCloud Notes/Recipes/Pancakes/Pancakes.txt", text: "Pancakes\nFlour, eggs, milk." },
      { path: "iCloud Notes/Recipes/Pancakes/Attachments/photo.heic", text: "" },
      { path: "iCloud Notes/Recipes/Empty.txt", text: "  " },
      { path: "__MACOSX/iCloud Notes/._Ideas.txt", text: "junk" },
    ],
    now,
  );
  assert.deepEqual(p.notes.map((n) => [n.title, n.folder, n.body]), [
    ["Ideas", [], "A shed with a green roof."],
    ["Pancakes", ["Recipes"], "Flour, eggs, milk."],
  ]);
  // The photo in Pancakes' own folder is Pancakes' to bring.
  assert.deepEqual(p.notes[1].files, ["Recipes/Pancakes/Attachments/photo.heic"]);
  assert.deepEqual(p.left, { attachments: 0, databases: 0, empty: 1, cut: 0, deep: 0, trashed: 0, locked: 0 });
});

test("tells an Apple Notes export apart", () => {
  assert.ok(sniffAppleNotes("iCloud Notes.zip", "") > 0.5);
  assert.equal(sniffAppleNotes("vault.zip", ""), 0);
});
