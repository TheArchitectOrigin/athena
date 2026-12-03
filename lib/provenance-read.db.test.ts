// Reading provenance back (lib/provenance-read.ts) on Postgres with every migration applied: counts by kind for a
// source and for an account, archived rows left out, the newest items with their titles opened, paging that neither
// repeats nor skips, one item's source and account named, and an account that's gone leaving its items their source.
// Also the API routes (netlify/lib/provenance-routes.ts) through the real /api function.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/provenance-read.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Works on a source of its own (Daylio) and an account it adds, and clears both first.
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
const MASTER = "master-token-for-tests";
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.MCP_BEARER_TOKEN = MASTER;
  (globalThis as { Netlify?: unknown }).Netlify = { env: { get: (k: string) => process.env[k] } };
}
const skip = !url && "set ATHENA_TEST_DB_URL";
const KEY = "daylio";

async function fresh(): Promise<string> {
  const { qRaw } = await import("./db");
  for (const t of ["notes", "events", "commitments", "day_entries", "saved_items", "purchases", "sensitive_blobs"]) await qRaw(`DELETE FROM ${t} WHERE source_id = $1`, [KEY]);
  await qRaw(`DELETE FROM connectors WHERE name = 'Provenance test account'`);
  const [c] = await qRaw<{ id: string }>(`INSERT INTO connectors (name, provider, account_label, url, status) VALUES ('Provenance test account', 'daylio', 'home', 'https://mcp.example.com', 'connected') RETURNING id::text`);
  return c.id;
}

test("a source's and an account's counts, newest items and paging", { skip }, async () => {
  const { qRaw, createNote, sealer } = await import("./db");
  const { provenanceCounts, provenanceItems, provenanceSummary } = await import("./provenance-read");
  const account = await fresh();
  const from = { source_id: KEY, connector_id: account, via: "import" as const };
  const s = await sealer();

  const notes = [];
  for (let i = 0; i < 5; i++) notes.push(await createNote({ title: `Mood note ${i}`, provenance: from }));
  // Spread them out in time, oldest first, so the order is certain.
  for (const [i, n] of notes.entries()) await qRaw(`UPDATE notes SET created_at = now() - make_interval(days => $2::int) WHERE id = $1`, [n.id, 10 - i]);
  await qRaw(`UPDATE notes SET archived_at = now() WHERE id = $1`, [notes[0].id]);
  await qRaw(
    `INSERT INTO day_entries (date, kind, source, external_id, ext_key, title, source_id, via, created_at)
     VALUES ('2026-11-20', 'other', 'daylio', 'p1', 'prov-k1', $1, $2, 'import', now() - interval '1 day')`,
    [s.text("Felt rested"), KEY],
  );
  await qRaw(`INSERT INTO commitments (title, source_id, via) VALUES ($1, $2, 'sync')`, [s.text("Book a walk"), KEY]);

  const counts = await provenanceCounts({ source_id: KEY });
  assert.deepEqual(Object.fromEntries(counts.map((c) => [c.kind, c.count])), { note: 4, todo: 1, day: 1 });
  // The account brought the notes only.
  assert.deepEqual(await provenanceCounts({ connector_id: account }), [{ kind: "note", count: 4 }]);

  const first = await provenanceItems({ source_id: KEY }, { limit: 2 });
  assert.equal(first.items.length, 2);
  assert.equal(first.items[0].kind, "todo");
  assert.equal(first.items[0].title, "Book a walk", "titles are opened");
  assert.deepEqual([first.items[1].kind, first.items[1].title, first.items[1].day], ["day", "Felt rested", "2026-11-20"]);
  assert.ok(first.next);

  // Paging walks the rest without repeating or skipping, then stops.
  const seen = [...first.items];
  let next: string | null = first.next;
  while (next) {
    const page = await provenanceItems({ source_id: KEY }, { limit: 2, before: next });
    seen.push(...page.items);
    next = page.next;
  }
  assert.equal(seen.length, 6);
  assert.equal(new Set(seen.map((x) => x.id)).size, 6);
  assert.deepEqual(seen.slice(2).map((x) => x.title), ["Mood note 4", "Mood note 3", "Mood note 2", "Mood note 1"]);

  const onlyNotes = await provenanceSummary({ source_id: KEY }, { kind: "note" });
  assert.equal(onlyNotes.total, 6);
  assert.ok(onlyNotes.items.every((x) => x.kind === "note"));
});

test("one item: its source and account named; nothing when unknown; the source stays when the account goes", { skip }, async () => {
  const { qRaw, createNote } = await import("./db");
  const { itemProvenance } = await import("./provenance-read");
  const account = await fresh();
  const synced = await createNote({ title: "From the account", provenance: { source_id: KEY, connector_id: account, via: "sync" } });
  const plain = await createNote({ title: "Typed" });

  assert.deepEqual(await itemProvenance("note", synced.id), {
    via: "sync",
    source: { id: "daylio", key: "daylio", label: "Daylio" },
    account: { id: account, name: "Provenance test account", label: "home", provider: "daylio" },
  });
  assert.equal(await itemProvenance("note", plain.id), null);
  assert.equal(await itemProvenance("note", "00000000-0000-4000-8000-000000000000"), null);
  assert.equal(await itemProvenance("nonsense", synced.id), null);

  await qRaw(`DELETE FROM connectors WHERE id = $1`, [account]);
  const after = await itemProvenance("note", synced.id);
  assert.deepEqual(after, { via: "sync", source: { id: "daylio", key: "daylio", label: "Daylio" }, account: null });
});

test("the API: a source's and an account's provenance, and an item's", { skip }, async () => {
  const { createNote } = await import("./db");
  const api = (await import("#netlify/functions/api")).default;
  const get = async (path: string) => {
    const res = await api(new Request(`https://athena.test/api${path}`, { headers: { Authorization: `Bearer ${MASTER}` } }), {} as never);
    return { status: res.status, body: (await res.json()) as any };
  };
  const account = await fresh();
  const note = await createNote({ title: "Through the API", provenance: { source_id: KEY, connector_id: account, via: "import" } });

  const bySource = await get(`/sources/${KEY}/provenance`);
  assert.equal(bySource.status, 200);
  assert.equal(bySource.body.source.label, "Daylio");
  assert.equal(bySource.body.total, 1);
  assert.equal(bySource.body.items[0].title, "Through the API");

  const byAccount = await get(`/connectors/${account}/provenance?kind=note&limit=5`);
  assert.equal(byAccount.status, 200);
  assert.equal(byAccount.body.account.name, "Provenance test account");
  assert.deepEqual(byAccount.body.counts, [{ kind: "note", count: 1 }]);

  const item = await get(`/provenance/note/${note.id}`);
  assert.equal(item.body.provenance.source.label, "Daylio");
  // The note's own route carries it too.
  assert.equal((await get(`/notes/${note.id}`)).body.provenance.via, "import");

  assert.equal((await get(`/sources/not_a_source/provenance`)).status, 404);
  assert.equal((await get(`/sources/${KEY}/provenance?kind=nonsense`)).status, 400);
  assert.equal((await get(`/connectors/00000000-0000-4000-8000-000000000000/provenance`)).status, 404);
});
