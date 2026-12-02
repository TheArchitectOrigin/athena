// Provenance (0109_provenance, lib/provenance.ts) on Postgres with every migration applied: the migration runs twice
// and backfills only what an old value says for certain; store functions write the three columns when given a
// provenance and NULLs when not; an upsert keeps the first writer's; removing an account clears its connector_id; the
// database refuses a way in or a source key that isn't one.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/provenance.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Uses fixed test keys; empties the tables it writes first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.ANTHROPIC_API_KEY ??= "test";
}
const skip = !url && "set ATHENA_TEST_DB_URL";
const MIGRATION = readFileSync(join(import.meta.dirname, "../netlify/database/migrations/0109_provenance/migration.sql"), "utf8");

type Row = { source_id: string | null; connector_id: string | null; via: string | null };
const COLS = "source_id, connector_id, via";
const plain = (r: Row | undefined) => (r ? { source_id: r.source_id, connector_id: r.connector_id, via: r.via } : r);

async function account(provider: string): Promise<string> {
  const { qRaw } = await import("./db");
  const [c] = await qRaw<{ id: string }>(`INSERT INTO connectors (name, provider, url, status) VALUES ($1, $2, 'https://mcp.example.com', 'connected') RETURNING id`, [provider, provider]);
  return c.id;
}

test("0109 runs twice and backfills only what an old value names for certain", { skip }, async () => {
  const { qRaw, sealer, upsertPerson } = await import("./db");
  for (const t of ["day_entries", "work_items", "identities", "document_exports", "saved_items", "trip_bookings", "trips", "purchases", "people", "connectors"]) await qRaw(`DELETE FROM ${t}`);
  const s = await sealer();
  const docs = await account("google-docs");
  const person = await upsertPerson({ name: "Priya Shah" });

  // Rows as they were before 0109: the old columns only.
  await qRaw(
    `INSERT INTO day_entries (date, kind, source, external_id, ext_key, title) VALUES
       ('2026-11-02', 'listened', 'lastfm', 'a', 'k-lastfm', $1),
       ('2026-11-02', 'habit', 'athena', 'b', 'k-athena', $1),
       ('2026-11-02', 'other', 'gone_source', 'c', 'k-gone', $1)`,
    [s.text("x")],
  );
  await qRaw(`INSERT INTO work_items (source, item_key, kind, sealed) VALUES ('github', 'abcdefghijklmnop', 'pr', $1)`, [s.text("{}")]);
  await qRaw(`INSERT INTO identities (person_id, kind, source, value) VALUES ($1, 'chat', 'slack', $2), ($1, 'email', NULL, $3)`, [person.id, s.text("priya"), s.text("priya@example.com")]);
  await qRaw(`INSERT INTO document_exports (provider, connector_id, kind, external_id) VALUES ('google-docs', $1, 'doc', 'doc-1')`, [docs]);
  await qRaw(`INSERT INTO saved_items (kind, source) VALUES ('note', 'extension'), ('note', 'app')`);
  const [trip] = await qRaw<{ id: string }>(`INSERT INTO trips (title, source) VALUES ($1, 'manual') RETURNING id`, [s.text("Lisbon")]);
  await qRaw(`INSERT INTO trips (title, source) VALUES ($1, 'gmail-work')`, [s.text("Porto")]);
  await qRaw(`INSERT INTO trip_bookings (trip_id, title, start_date, source, provider) VALUES ($1, $2, '2026-12-01', 'manual', $3)`, [trip.id, s.text("Flight"), s.text("An Airline")]);
  await qRaw(`INSERT INTO purchases (retailer, source) VALUES ($1, 'manual'), ($1, 'email-digest')`, [s.text("A Shop")]);

  await qRaw(MIGRATION);
  await qRaw(MIGRATION);

  const days = await qRaw<Row & { source: string }>(`SELECT source, ${COLS} FROM day_entries ORDER BY source`);
  assert.deepEqual(days.map((d) => [d.source, d.source_id, d.via]), [["athena", null, null], ["gone_source", null, null], ["lastfm", "lastfm", null]]);
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM work_items`))[0]), { source_id: "github", connector_id: null, via: null });
  const ids = await qRaw<Row & { kind: string }>(`SELECT kind, ${COLS} FROM identities ORDER BY kind`);
  assert.deepEqual(ids.map((i) => [i.kind, i.source_id]), [["chat", "slack"], ["email", null]]);
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM document_exports`))[0]), { source_id: "google_docs", connector_id: docs, via: null });
  assert.deepEqual((await qRaw<Row & { source: string }>(`SELECT source, ${COLS} FROM saved_items ORDER BY source`)).map((r) => [r.source, r.via, r.source_id]), [["app", null, null], ["extension", "extension", null]]);
  assert.deepEqual((await qRaw<Row & { source: string }>(`SELECT source, ${COLS} FROM trips ORDER BY source`)).map((r) => [r.source, r.via]), [["gmail-work", null], ["manual", "manual"]]);
  assert.deepEqual((await qRaw<Row>(`SELECT ${COLS} FROM trip_bookings`)).map(plain), [{ source_id: null, connector_id: null, via: "manual" }]);
  assert.deepEqual((await qRaw<Row & { source: string }>(`SELECT source, ${COLS} FROM purchases ORDER BY source`)).map((r) => [r.source, r.via]), [["email-digest", null], ["manual", "manual"]]);
  // Nothing else was guessed.
  assert.deepEqual((await qRaw<Row>(`SELECT ${COLS} FROM people`)).map(plain), [{ source_id: null, connector_id: null, via: null }]);
});

test("store functions write a provenance when given one, NULLs when not", { skip }, async () => {
  const { qRaw, createNote, upsertPerson, upsertEvent } = await import("./db");
  const { writeEntries } = await import("./days");
  const { provenanceFromConnector } = await import("./provenance");
  for (const t of ["notes", "events", "day_entries", "people", "connectors"]) await qRaw(`DELETE FROM ${t}`);
  const cal = await account("google-calendar");
  const from = provenanceFromConnector({ id: cal, provider: "google-calendar" });

  const synced = await createNote({ title: "Meeting notes", provenance: from });
  const byHand = await createNote({ title: "A thought" });
  const notes = await qRaw<Row & { id: string }>(`SELECT id, ${COLS} FROM notes`);
  assert.deepEqual(plain(notes.find((n) => n.id === synced.id)), { source_id: "google_calendar", connector_id: cal, via: "sync" });
  assert.deepEqual(plain(notes.find((n) => n.id === byHand.id)), { source_id: null, connector_id: null, via: null });

  const event = await upsertEvent({ title: "Design review", date: "2026-12-03", provenance: from });
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM events WHERE id = $1`, [event.id]))[0]), { source_id: "google_calendar", connector_id: cal, via: "sync" });
  // A change to it leaves its provenance as it was.
  await upsertEvent({ id: event.id, title: "Design review (moved)" });
  assert.equal((await qRaw<Row>(`SELECT ${COLS} FROM events WHERE id = $1`, [event.id]))[0].via, "sync");

  // A person and the birthday event the same write adds.
  const person = await upsertPerson({ name: "Sam Rivers", birthday: "1990-04-12", provenance: { source_id: "icloud_contacts", via: "sync" } });
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM people WHERE id = $1`, [person.id]))[0]), { source_id: "icloud_contacts", connector_id: null, via: "sync" });
  assert.equal((await qRaw<Row>(`SELECT ${COLS} FROM events WHERE person_id = $1`, [person.id]))[0].source_id, "icloud_contacts");

  await writeEntries([{ date: "2026-11-30", entry: { kind: "listened", source: "lastfm", external_id: "2026-11-30:x", title: "A Song" } }], { provenance: { source_id: "lastfm", via: "import" } });
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM day_entries`))[0]), { source_id: "lastfm", connector_id: null, via: "import" });

  // Removing the account clears connector_id and keeps the rest.
  await qRaw(`DELETE FROM connectors WHERE id = $1`, [cal]);
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM notes WHERE id = $1`, [synced.id]))[0]), { source_id: "google_calendar", connector_id: null, via: "sync" });
});

test("an upsert keeps the first writer's provenance and fills what it lacks", { skip }, async () => {
  const { qRaw } = await import("./db");
  const { recordCollected } = await import("./connectors");
  const { saveWorkItems } = await import("./work");
  await qRaw(`DELETE FROM collected_items`);
  await qRaw(`DELETE FROM work_items`);
  const item = { source: "digest-work", kind: "note" as const, externalId: "m-1", recordId: "6e5d4c3b-2a19-4f08-8e7d-6c5b4a392817", title: "A digest" };
  await recordCollected(item);
  await recordCollected({ ...item, provenance: { source_id: "gmail", via: "email" } });
  await recordCollected({ ...item, provenance: { source_id: "outlook_mail", via: "sync" } });
  assert.deepEqual(plain((await qRaw<Row>(`SELECT ${COLS} FROM collected_items`))[0]), { source_id: "gmail", connector_id: null, via: "email" });

  const issue = { kind: "issue" as const, source: "linear", id: "i9", identifier: "ENG-9", title: "Fix the form", started: "2026-11-02T09:00:00Z" };
  await saveWorkItems([issue], { provenance: { source_id: "linear", via: "sync" } });
  await saveWorkItems([{ ...issue, title: "Fix the form, again" }], { provenance: { source_id: "linear", via: "flow" } });
  assert.equal((await qRaw<Row>(`SELECT ${COLS} FROM work_items`))[0].via, "sync");
});

test("the database refuses a way in, a source key or an account that isn't one", { skip }, async () => {
  const { qRaw, sealer } = await import("./db");
  const s = await sealer();
  await assert.rejects(qRaw(`INSERT INTO notes (title, via) VALUES ($1, 'fax')`, [s.text("x")]), /notes_via_check/);
  await assert.rejects(qRaw(`INSERT INTO notes (title, source_id) VALUES ($1, 'Google-Calendar')`, [s.text("x")]), /notes_source_id_format/);
  await assert.rejects(qRaw(`INSERT INTO notes (title, connector_id) VALUES ($1, '6e5d4c3b-2a19-4f08-8e7d-6c5b4a392817')`, [s.text("x")]), /notes_connector_id_fkey/);
});
