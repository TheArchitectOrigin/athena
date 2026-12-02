// Notion's request rules (./rules.ts): what a write may do, its ids and its links.
// Run: npx tsx --test sources/notion/rules.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { notionCreated, notionId, notionLink, notionWriteProblem } from "./rules";

const PARENT = "1a2b3c4d5e6f40718293a4b5c6d7e8f9";
const MINE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const THEIRS = "ffffffffffff4fffbfffffffffffffff";
const rules = { parentId: PARENT, own: new Set([MINE]) };

test("Notion: create only under the chosen parent, one page, title and Markdown", () => {
  const create = (args: unknown) => notionWriteProblem("notion-create-pages", args, rules);
  assert.equal(create({ parent: { page_id: "1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9" }, pages: [{ properties: { title: "Design review" }, content: "# Hi" }] }), null);
  assert.notEqual(create({ parent: { page_id: THEIRS }, pages: [{ properties: { title: "x" } }] }), null);
  assert.notEqual(create({ parent: { database_id: PARENT }, pages: [{ properties: { title: "x" } }] }), null);
  assert.notEqual(create({ parent: { page_id: PARENT }, pages: [{}, {}] }), null);
  assert.notEqual(create({ parent: { page_id: PARENT }, pages: [{ properties: { title: "x", Status: "Done" } }] }), null);
  assert.notEqual(notionWriteProblem("notion-create-pages", { parent: { page_id: PARENT }, pages: [{}] }, { parentId: null, own: new Set() }), null);
});

test("Notion: updates only to pages Athena made; never move, delete or anything else", () => {
  const update = (data: unknown) => notionWriteProblem("notion-update-page", { data }, rules);
  assert.equal(update({ page_id: MINE.replace(/-/g, ""), command: "insert_content_after", new_str: "More" }), null);
  assert.equal(update({ page_id: MINE, command: "update_properties", properties: { title: "Undone in Athena" } }), null);
  assert.equal(update({ page_id: MINE, command: "replace_content", new_str: "" }), null);
  assert.notEqual(update({ page_id: THEIRS, command: "insert_content_after", new_str: "More" }), null);
  assert.notEqual(update({ page_id: THEIRS, command: "replace_content", new_str: "" }), null);
  assert.notEqual(update({ page_id: MINE, command: "replace_content_range", new_str: "x" }), null);
  assert.notEqual(update({ page_id: MINE, command: "update_properties", properties: { archived: true } }), null);
  for (const name of ["notion-duplicate-page", "notion-delete-page", "notion-create-database", "notion-update-page-properties", "Notion-Create-Pages", "notion-create-pages "]) {
    assert.notEqual(notionWriteProblem(name, {}, rules), null, name);
  }
});

test("Notion: ids and links", () => {
  assert.equal(notionId("https://www.notion.so/Design-review-1a2b3c4d5e6f40718293a4b5c6d7e8f9"), PARENT);
  assert.equal(notionId("nope"), null);
  assert.deepEqual(notionCreated(`Created 1 page: {"id":"x","url":"https://www.notion.so/Design-review-${PARENT}"}`), { id: PARENT, url: `https://www.notion.so/Design-review-${PARENT}` });
  assert.equal(notionLink("https://evil.example/" + PARENT, PARENT), `https://www.notion.so/${PARENT}`);
});

const REMOVED = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";

test("Notion: Undo moves only a page Athena made, only under its own Removed by Athena page", () => {
  const own = new Set([MINE, REMOVED]);
  const move = (args: unknown, removedId: string | null = REMOVED) => notionWriteProblem("notion-move-pages", args, { parentId: PARENT, own, removedId });
  assert.equal(move({ page_or_database_ids: [MINE], new_parent: { page_id: REMOVED } }), null);
  assert.equal(move({ page_or_database_ids: [MINE.replace(/-/g, "")], new_parent: { type: "page_id", page_id: REMOVED } }), null);
  assert.notEqual(move({ page_or_database_ids: [THEIRS], new_parent: { page_id: REMOVED } }), null, "not the owner's own pages");
  assert.notEqual(move({ page_or_database_ids: [MINE], new_parent: { page_id: PARENT } }), null, "nowhere but Removed by Athena");
  assert.notEqual(move({ page_or_database_ids: [MINE, REMOVED], new_parent: { page_id: REMOVED } }), null, "one page at a time");
  assert.notEqual(move({ page_or_database_ids: [MINE], new_parent: { page_id: REMOVED } }, null), null, "no Removed page yet");
  assert.notEqual(move({ page_or_database_ids: [MINE], new_parent: { page_id: THEIRS } }, THEIRS), null, "a Removed page Athena didn't make");
  assert.notEqual(move({ page_or_database_ids: [MINE], new_parent: { database_id: REMOVED } }), null);
  assert.notEqual(move({ page_or_database_ids: [REMOVED], new_parent: { page_id: REMOVED } }), null);
});
