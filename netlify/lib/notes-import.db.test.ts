// Real path for notes imports: /api/import/:source with the parts notes and links (notes-import.ts), on Postgres with
// every migration applied.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test netlify/lib/notes-import.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Uses fixed test keys; empties notes, folders and collected items first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { importFile, importLink } from "#lib/notes-import";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.ANTHROPIC_API_KEY ??= "test";
}

const setup = async () => {
  const { handleImportRoute } = await import("./days/import-route");
  const db = await import("#lib/db");
  const { createFolder } = await import("#lib/note-folders");
  await db.qRaw(`DELETE FROM collected_items`);
  await db.qRaw(`DELETE FROM note_versions`);
  await db.qRaw(`DELETE FROM notes`);
  await db.qRaw(`DELETE FROM note_folders`);
  await db.qRaw(`DELETE FROM settings WHERE key LIKE 'import.file-%'`);
  const call = async (path: string, body: unknown) => {
    const u = new URL(`https://athena.test/api${path}`);
    const req = new Request(u, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
    const res = (await handleImportRoute(req, u, u.pathname.split("/").filter(Boolean), (d, s = 200) => Response.json(d, { status: s })))!;
    return { status: res.status, json: JSON.parse(await res.text()) };
  };
  return { call, db, createFolder };
};

const vault = [
  { key: "Home.md", title: "Home", body: `Start at ${importLink("the allotment", "Projects/Allotment.md")} and ${importLink("Gone", "Gone.md")}.`, folder: [], tags: ["index"], created: "2024-02-01T12:00:00.000Z" },
  { key: "Projects/Allotment.md", title: "Allotment", body: `Beds. Back to ${importLink("Home", "Home.md")}.`, folder: ["Projects"], tags: ["veg/beans"] },
  { key: "Projects/Shed/Roof.md", title: "Roof", body: "Green.", folder: ["Projects", "Shed"], tags: [] },
];
const file = { items: 3, days: 0 };

test("notes import: made once in their folders, sealed, links found, and the owner's changes kept", { skip: !url }, async () => {
  const { call, db, createFolder } = await setup();
  // A folder the owner already has is reused, whatever its case.
  const mine = await createFolder({ name: "projects" });

  const first = await call("/import/obsidian", { part: "notes", notes: vault, file });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  const { ids, ...rest } = first.json;
  assert.deepEqual(Object.keys(ids).sort(), ["Home.md", "Projects/Allotment.md", "Projects/Shed/Roof.md"]);
  assert.deepEqual({ ...rest, keys: [...rest.keys].sort() }, { created: 3, archived: 0, kept: 0, folders_made: 1, folders_full: 0, keys: ["Home.md", "Projects/Allotment.md", "Projects/Shed/Roof.md"] });

  const notes = await db.listNotes({ source: "obsidian", limit: 10 });
  const by = Object.fromEntries(notes.map((n) => [n.title, n]));
  assert.equal(by.Home.body, "Start at the allotment and Gone.");
  assert.deepEqual(by.Home.tags, ["index"]);
  assert.equal(new Date(by.Home.created_at).toISOString(), "2024-02-01T12:00:00.000Z");
  assert.ok(Date.now() - new Date(by.Home.updated_at).getTime() < 60_000, "updated now, so it syncs");
  assert.equal(by.Allotment.folder_id, mine.id);
  const [shed] = await db.q<{ id: string; parent_id: string }>(`SELECT id, parent_id FROM note_folders WHERE id = $1`, [by.Roof.folder_id]);
  assert.equal(shed.parent_id, mine.id);

  // Titles sealed, and no file name stored in the clear.
  const raw = await db.qRaw<{ title: string }>(`SELECT title FROM notes WHERE id = $1`, [by.Home.id]);
  assert.notEqual(raw[0].title, "Home");
  const ext = await db.qRaw<{ external_id: string; source: string; source_id: string; via: string }>(`SELECT external_id, source, source_id, via FROM collected_items`);
  assert.equal(ext.length, 3);
  assert.ok(ext.every((r) => r.source === "import:obsidian" && r.source_id === "obsidian" && r.via === "import" && !/\.md|Home|Projects/.test(r.external_id)));

  // Links: each note's links go to the notes they became; one to a note the export lacks stays words.
  const linked = await call("/import/obsidian", { part: "links", notes: vault.slice(0, 2).map(({ key, body }) => ({ key, body })), file });
  assert.deepEqual(linked.json, { linked: 2, changed: 0 });
  assert.equal((await db.getNote(by.Home.id))!.body, `Start at [the allotment](athena://note/${by.Allotment.id}) and Gone.`);
  // Sent again: nothing to do.
  assert.deepEqual((await call("/import/obsidian", { part: "links", notes: vault.slice(0, 2).map(({ key, body }) => ({ key, body })), file })).json, { linked: 0, changed: 0 });

  // The same export again adds nothing; one the owner deleted stays deleted, one they changed stays changed.
  await db.qRaw(`DELETE FROM notes WHERE id = $1`, [by.Roof.id]);
  await db.updateNote(by.Allotment.id, { body: "My own words." }, { by: "owner" });
  const again = await call("/import/obsidian", { part: "notes", notes: vault, file });
  assert.deepEqual(again.json, { created: 0, archived: 0, kept: 3, folders_made: 0, folders_full: 0, keys: [], ids: {} });
  assert.equal((await db.getNote(by.Allotment.id))!.body, "My own words.");
  assert.equal((await db.listNotes({ source: "obsidian", limit: 10 })).length, 2);

  // Bad input is refused plainly, and another format's notes are kept apart.
  assert.equal((await call("/import/obsidian", { part: "notes", notes: [], file })).status, 400);
  assert.equal((await call("/import/obsidian", { days: [] })).status, 400);
  const other = await call("/import/notion", { part: "notes", notes: [{ key: "Home.md", title: "Home", body: "From Notion", folder: [], tags: [] }], file });
  assert.equal(other.json.created, 1);
});

test("notes import: a changed note keeps its links as words", { skip: !url }, async () => {
  const { call, db } = await setup();
  await call("/import/apple-notes", { part: "notes", notes: vault.slice(0, 2), file });
  const [home] = (await db.listNotes({ source: "apple-notes", limit: 10 })).filter((n) => n.title === "Home");
  await db.updateNote(home.id, { body: "Rewritten." }, { by: "owner" });
  const r = await call("/import/apple-notes", { part: "links", notes: vault.slice(0, 2).map(({ key, body }) => ({ key, body })), file });
  assert.deepEqual(r.json, { linked: 1, changed: 1 });
  assert.equal((await db.getNote(home.id))!.body, "Rewritten.");
});

test("notes import: a note archived in the app it came from goes straight to Archived, and stays put", { skip: !url }, async () => {
  const { call, db } = await setup();
  const notes = [
    { key: "Shopping.json", title: "Shopping", body: "- [ ] Eggs", folder: [], tags: ["Home"] },
    { key: "Old.json", title: "Old list", body: "Done with this", folder: [], tags: [], archived: true },
  ];
  const r = await call("/import/google-keep", { part: "notes", notes, file });
  assert.deepEqual({ created: r.json.created, archived: r.json.archived }, { created: 2, archived: 1 });
  const all = await db.listNotes({ source: "google-keep", limit: 10, includeArchived: true });
  assert.deepEqual(all.map((n) => [n.title, !!n.archived_at]).sort(), [["Old list", true], ["Shopping", false]]);
  const again = await call("/import/google-keep", { part: "notes", notes, file });
  assert.deepEqual({ created: again.json.created, kept: again.json.kept }, { created: 0, kept: 2 });
  assert.equal((await call("/import/google-keep", { part: "notes", notes: [{ ...notes[0], key: "x", archived: "yes" }], file })).status, 400);
});

test("notes import: the notes part gives each new note's id, and the links pass names the pictures that came over", { skip: !url }, async () => {
  const { call, db } = await setup();
  const body = `Garden. ${importFile("photo", "attachments/photo.png")} and ${importFile("clip", "attachments/clip.png")}`;
  const made = await call("/import/obsidian", { part: "notes", notes: [{ key: "Garden.md", title: "Garden", body, folder: [], tags: [] }], file });
  const id = made.json.ids["Garden.md"];
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal((await db.getNote(id))!.body, "Garden.  and ");
  const linked = await call("/import/obsidian", { part: "links", notes: [{ key: "Garden.md", body, files: ["attachments/photo.png"] }], file });
  assert.deepEqual(linked.json, { linked: 1, changed: 0 });
  assert.equal((await db.getNote(id))!.body, "Garden. *photo.png, in Files* and ");
});
