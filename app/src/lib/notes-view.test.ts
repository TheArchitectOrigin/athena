import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_VIEW, filterNotes, groupNotes, parseView, sortNotes, viewChanged, type NotesView } from "./notes-view";
import type { NoteType } from "../types";

const now = new Date("2026-06-15T12:00:00.000Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const note = (id: string, o: { title?: string; type?: NoteType; edited?: number; made?: number; tags?: string[]; folder?: string | null; source?: string | null } = {}) => ({
  id,
  title: o.title ?? id,
  body: "",
  type: o.type ?? "note",
  source: o.source ?? "manual",
  tags: o.tags ?? [],
  folder_id: o.folder ?? null,
  created_at: daysAgo(o.made ?? o.edited ?? 0),
  updated_at: daysAgo(o.edited ?? 0),
});
const view = (o: Partial<NotesView> = {}): NotesView => ({ ...DEFAULT_VIEW, ...o });
const ids = (list: Array<{ id: string }>) => list.map((n) => n.id);
const words = { folder: (id: string) => (id === "gone" ? null : id[0].toUpperCase() + id.slice(1)), source: (k: string | null) => k ?? "Manual" };

test("a stored view keeps what it knows and drops what it doesn't", () => {
  assert.deepEqual(parseView({ sort: "title", dir: "asc", group: "tag", type: "project", since: "week", tagOrder: "count" }), { sort: "title", dir: "asc", group: "tag", type: "project", since: "week", tagOrder: "count" });
  assert.deepEqual(parseView({ sort: "size", group: 3, type: "poem" }), DEFAULT_VIEW);
  assert.deepEqual(parseView(null), DEFAULT_VIEW);
  assert.equal(viewChanged(view({ tagOrder: "count" })), false);
  assert.equal(viewChanged(view({ since: "month" })), true);
});

test("sorts by edited, created or title, either way, ties by newest edit", () => {
  const notes = [note("b", { edited: 1, made: 30 }), note("a", { edited: 5, made: 2 }), note("c", { edited: 3, made: 10 })];
  assert.deepEqual(ids(sortNotes(notes, view())), ["b", "c", "a"]);
  assert.deepEqual(ids(sortNotes(notes, view({ dir: "asc" }))), ["a", "c", "b"]);
  assert.deepEqual(ids(sortNotes(notes, view({ sort: "created" }))), ["a", "c", "b"]);
  assert.deepEqual(ids(sortNotes(notes, view({ sort: "title", dir: "asc" }))), ["a", "b", "c"]);
  assert.deepEqual(ids(sortNotes(notes, view({ sort: "title", dir: "desc" }))), ["c", "b", "a"]);
});

test("by title, untitled notes go last and numbers sort as numbers", () => {
  const notes = [note("x", { title: "" }), note("n10", { title: "Note 10" }), note("n2", { title: "note 2" })];
  assert.deepEqual(ids(sortNotes(notes, view({ sort: "title", dir: "asc" }))), ["n2", "n10", "x"]);
  assert.deepEqual(ids(sortNotes(notes, view({ sort: "title", dir: "desc" }))), ["n10", "n2", "x"]);
});

test("filters to one type and to what was edited lately", () => {
  const notes = [note("p", { type: "project", edited: 2 }), note("old", { type: "project", edited: 40 }), note("n", { edited: 1 })];
  assert.deepEqual(ids(filterNotes(notes, view({ type: "project" }), now.getTime())), ["p", "old"]);
  assert.deepEqual(ids(filterNotes(notes, view({ since: "week" }), now.getTime())), ["p", "n"]);
  assert.deepEqual(ids(filterNotes(notes, view({ type: "project", since: "month" }), now.getTime())), ["p"]);
});

test("groups by day in the sort's direction", () => {
  const sorted = sortNotes([note("t", { edited: 0 }), note("o", { edited: 100 }), note("w", { edited: 4 })], view({ dir: "asc" }));
  const groups = groupNotes(sorted, view({ dir: "asc" }), words, now);
  assert.deepEqual(groups.map((g) => g.label), ["Older", "Previous 7 days", "Today"]);
});

test("groups by folder, type, source and first tag, with the rest last", () => {
  const notes = [note("a", { folder: "work", tags: ["ai/openai", "zz"] }), note("b", { folder: null, type: "capture", source: "granola" }), note("c", { folder: "home", type: "project", tags: ["AI"] }), note("d", { folder: "gone" })];
  assert.deepEqual(groupNotes(notes, view({ group: "folder" }), words, now).map((g) => `${g.label}:${ids(g.notes)}`), ["Home:c", "Work:a", "Not in a folder:b,d"]);
  assert.deepEqual(groupNotes(notes, view({ group: "type" }), words, now).map((g) => g.label), ["Notes", "Captures", "Projects"]);
  assert.deepEqual(groupNotes(notes, view({ group: "source" }), words, now).map((g) => g.label), ["granola", "manual"]);
  assert.deepEqual(groupNotes(notes, view({ group: "tag" }), words, now).map((g) => `${g.label}:${ids(g.notes)}`), ["#ai:a,c", "Untagged:b,d"]);
  assert.deepEqual(groupNotes(notes, view({ group: "none" }), words, now).map((g) => g.notes.length), [4]);
});
