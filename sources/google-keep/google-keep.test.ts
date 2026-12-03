// Google Keep from a Takeout zip as notes (./importer.ts), on made-up notes.
// Run: npx tsx --test sources/google-keep/google-keep.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGoogleKeep, sniffGoogleKeep } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");
const keep = (name: string, o: object) => ({ path: `Takeout/Keep/${name}.json`, text: JSON.stringify(o) });

test("notes, lists, labels, links, archived and trashed", () => {
  const p = parseGoogleKeep(
    [
      keep("Shopping", { title: "Shopping", listContent: [{ text: "Eggs", isChecked: false }, { text: "Bread", isChecked: true }], labels: [{ name: "Home" }], createdTimestampUsec: 1709370930000000, isArchived: false, isTrashed: false }),
      keep("2024-03-02T09_15_30.000Z", { title: "", textContent: "Ring the garage about the MOT\nBefore Friday", annotations: [{ url: "https://example.com/mot", title: "MOT booking" }], attachments: [{ filePath: "a.png" }], isArchived: true, isTrashed: false, userEditedTimestampUsec: 1709370930000000 }),
      keep("Old", { title: "Old", textContent: "Gone", isTrashed: true }),
      { path: "Takeout/Keep/Shopping.html", text: "<html></html>" },
      { path: "Takeout/Keep/a.png", text: "" },
      { path: "Takeout/Drive/Plan.json", text: JSON.stringify({ title: "Not Keep", textContent: "x" }) },
      { path: "Takeout/archive_browser.html", text: "" },
    ],
    now,
  );
  assert.deepEqual(
    p.notes.map((n) => [n.title, n.body, n.tags, n.archived ?? false]),
    [
      ["Shopping", "- [ ] Eggs\n- [x] Bread", ["Home"], false],
      ["Ring the garage about the MOT", "Ring the garage about the MOT\nBefore Friday\n\n- [MOT booking](https://example.com/mot)", [], true],
    ],
  );
  assert.equal(p.notes[0].created, "2024-03-02T09:15:30.000Z");
  assert.equal(p.notes[0].key, "Shopping.json");
  assert.deepEqual(p.notes[1].files, ["Takeout/Keep/a.png"]);
  assert.deepEqual(p.left, { attachments: 0, databases: 0, empty: 0, cut: 0, deep: 0, trashed: 1, locked: 0 });
});

test("a Takeout with only Keep in it, and loose JSON files from it", () => {
  const only = parseGoogleKeep([keep("Shopping", { title: "Shopping", textContent: "Eggs" }), { path: "Takeout/Keep/a.png", text: "" }], now);
  assert.deepEqual(only.notes.map((n) => n.title), ["Shopping"]);
  const loose = parseGoogleKeep([{ path: "Shopping.json", text: JSON.stringify({ title: "Shopping", textContent: "Eggs" }) }, { path: "other.json", text: "[1, 2]" }], now);
  assert.deepEqual(loose.notes.map((n) => n.title), ["Shopping"]);
});

test("tells a Takeout with Keep apart", () => {
  assert.ok(sniffGoogleKeep("takeout-20240302.zip", "Takeout/Keep/Shopping.json") > 0.5);
  assert.equal(sniffGoogleKeep("vault.zip", ""), 0);
});
