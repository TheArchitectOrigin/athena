// Source settings on real Postgres: a key carried over by migration 0106 (ElevenLabs), 0107 (a map tile key) or 0108 (TMDB) is
// read with readSourceSettings, sealed again for its new place, and the service picks carry over without undoing
// one another. Each migration runs twice.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test netlify/lib/source-settings.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Uses fixed test keys; rewrites the settings rows it reads. No service is called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
}
const skip = !url && "set ATHENA_TEST_DB_URL";
const migration = (name: string) => readFileSync(join(import.meta.dirname, "../database/migrations", name, "migration.sql"), "utf8");

async function setup() {
  const { qRaw } = await import("../../lib/db");
  const box = await import("../../lib/secret-box");
  const S = await import("./source-settings");
  const { SOURCE_MANIFESTS } = await import("../../sources/index");
  const { settingsSecretContext } = await import("../../lib/source-settings");
  const run = async (sql: string) => void (await qRaw(sql));
  const row = async <T>(key: string) => (await qRaw<{ value: T }>(`SELECT value FROM settings WHERE key = $1`, [key]))[0]?.value ?? null;
  const put = (key: string, value: unknown) => qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)]);
  const manifest = (id: string) => SOURCE_MANIFESTS.find((m) => m.id === id)!;
  return { qRaw, box, S, run, row, put, manifest, settingsSecretContext };
}

test("0106: an ElevenLabs key from its old row is read, sealed again for its new place, and its choices carried", { skip }, async () => {
  const { qRaw, box, S, run, row, put, manifest, settingsSecretContext } = await setup();
  await qRaw(`DELETE FROM settings WHERE key = ANY($1)`, [["elevenlabs", "source:elevenlabs", "services"]]);
  const at = "2026-11-20T09:00:00Z";
  await put("elevenlabs", { key: box.seal("eleven-test-key", "settings\nelevenlabs"), voice: { id: "sampleVoice0001", name: "Juniper" }, status: "connected", connected_at: at, gemini_backup: false });

  const sql = migration("0106_source-settings");
  await run(sql);
  await run(sql);
  const moved = await row<{ values: Record<string, unknown>; secrets: Record<string, string>; state: Record<string, unknown> }>("source:elevenlabs");
  assert.deepEqual(moved?.values, { voice: "sampleVoice0001" });
  assert.deepEqual(moved?.state, { labels: { voice: "Juniper" }, connected_at: at });
  const before = moved!.secrets.api_key;
  assert.throws(() => box.open(before, settingsSecretContext("elevenlabs", "api_key")), "still sealed for the old row");
  assert.deepEqual(await row("services"), { "voice.speak": { use: "elevenlabs" }, "voice.listen": { use: "elevenlabs", backup: null } });

  const read = await S.readSourceSettings(manifest("elevenlabs"));
  assert.equal(read?.values.api_key, "eleven-test-key");
  assert.equal(read?.ready, true);
  const after = (await row<{ secrets: Record<string, string> }>("source:elevenlabs"))!.secrets.api_key;
  assert.notEqual(after, before, "sealed again");
  assert.equal(box.open(after, settingsSecretContext("elevenlabs", "api_key")), "eleven-test-key", "for its new place");
  assert.equal((await S.readSourceSettings(manifest("elevenlabs")))?.values.api_key, "eleven-test-key", "and read from there next time");
});

test("0107: a map tile key moves to its source, is resealed on first read, and becomes Maps' pick beside the voice picks", { skip }, async () => {
  const { qRaw, box, S, run, row, put, manifest, settingsSecretContext } = await setup();
  await qRaw(`DELETE FROM settings WHERE key = ANY($1)`, [["maps-art", "source:maptiler", "source:stadia", "services"]]);
  const at = "2026-11-21T10:00:00Z";
  const sealed = box.seal("tile-test-key", "settings\nmaps-art\ntiles");
  const tmdb = box.seal("tmdb-test-key", "settings\nmaps-art\ntmdb");
  await put("maps-art", { tiles: { provider: "maptiler", key: sealed, status: "working", added_at: at, checked_at: at }, tmdb: { key: tmdb, status: "working", added_at: at, checked_at: at } });
  await put("services", { "voice.speak": { use: "elevenlabs" } });

  const sql = migration("0107_map-tiles-service");
  await run(sql);
  await run(sql);
  assert.deepEqual(await row("source:maptiler"), { values: {}, secrets: { api_key: sealed }, state: { connected_at: at, checked_at: at } });
  assert.equal(await row("source:stadia"), null);
  assert.deepEqual(await row("services"), { "voice.speak": { use: "elevenlabs" }, "map.tiles": { use: "maptiler" } }, "added beside the voice picks");
  assert.equal(((await row<{ tmdb: { key: string } }>("maps-art"))!.tmdb.key), tmdb, "the old row is left as it was");

  const read = await S.readSourceSettings(manifest("maptiler"));
  assert.equal(read?.values.api_key, "tile-test-key");
  const after = (await row<{ secrets: Record<string, string> }>("source:maptiler"))!.secrets.api_key;
  assert.equal(box.open(after, settingsSecretContext("maptiler", "api_key")), "tile-test-key", "sealed again for its new place");

  const [use] = await S.useService("map.tiles");
  assert.equal(use.manifest.id, "maptiler");
  assert.equal(use.settings.values.api_key, "tile-test-key");

  // A refused Stadia key carries over as refused; a pick that's there already is kept.
  await qRaw(`DELETE FROM settings WHERE key = ANY($1)`, [["source:maptiler", "source:stadia"]]);
  await put("maps-art", { tiles: { provider: "stadia", key: box.seal("stadia-test-key", "settings\nmaps-art\ntiles"), status: "rejected", added_at: at, checked_at: at } });
  await put("services", { "map.tiles": { use: "maptiler", backup: null } });
  await run(sql);
  assert.deepEqual((await row<{ state: unknown }>("source:stadia"))?.state, { problem: "bad_key", refused_at: at, connected_at: at, checked_at: at });
  assert.deepEqual(await row("services"), { "map.tiles": { use: "maptiler", backup: null } });
  assert.equal((await S.readSourceSettings(manifest("stadia")))?.values.api_key, "stadia-test-key");

  // Nothing kept, or a provider Athena doesn't know: nothing written.
  await qRaw(`DELETE FROM settings WHERE key = ANY($1)`, [["source:maptiler", "source:stadia", "services"]]);
  await put("maps-art", { tiles: { provider: "elsewhere", key: sealed, status: "working", added_at: at, checked_at: at } });
  await run(sql);
  assert.equal((await qRaw(`SELECT 1 FROM settings WHERE key = ANY($1)`, [["source:maptiler", "source:stadia", "source:elsewhere", "services"]])).length, 0);
});

test("0108: a TMDB key moves to TMDB's own setting, is resealed on first read, and a refused one stays refused", { skip }, async () => {
  const { qRaw, box, S, run, row, put, manifest, settingsSecretContext } = await setup();
  const { tmdbKeys } = await import("../../sources/themoviedb/key");
  await qRaw(`DELETE FROM settings WHERE key = ANY($1)`, [["maps-art", "source:themoviedb"]]);
  const at = "2026-11-22T11:00:00Z";
  const sealed = box.seal("tmdb-test-key", "settings\nmaps-art\ntmdb");
  await put("maps-art", { tiles: { provider: "maptiler", key: box.seal("tile-test-key", "settings\nmaps-art\ntiles"), status: "working", added_at: at, checked_at: at }, tmdb: { key: sealed, status: "working", added_at: at, checked_at: at } });

  const sql = migration("0108_tmdb-key-setting");
  await run(sql);
  await run(sql);
  assert.deepEqual(await row("source:themoviedb"), { values: {}, secrets: { api_key: sealed }, state: { connected_at: at, checked_at: at } });
  assert.equal((await row<{ tmdb: { key: string } }>("maps-art"))!.tmdb.key, sealed, "the old row is left as it was");

  assert.equal(await tmdbKeys.key(), "tmdb-test-key", "the lookups read it from its new place");
  const after = (await row<{ secrets: Record<string, string> }>("source:themoviedb"))!.secrets.api_key;
  assert.notEqual(after, sealed, "sealed again");
  assert.equal(box.open(after, settingsSecretContext("themoviedb", "api_key")), "tmdb-test-key", "for its new place");
  assert.equal((await S.readSourceSettings(manifest("themoviedb")))?.ready, true);

  // Run again after the move: the source's row, resealed, is left alone.
  await run(sql);
  assert.equal((await row<{ secrets: Record<string, string> }>("source:themoviedb"))!.secrets.api_key, after);

  // TMDB turning the key away is noted, and lookups stop.
  await tmdbKeys.refused();
  assert.equal((await row<{ state: { problem?: string } }>("source:themoviedb"))!.state.problem, "bad_key");
  assert.equal(await tmdbKeys.key(), null);

  // A key TMDB had refused carries over as refused.
  await qRaw(`DELETE FROM settings WHERE key = 'source:themoviedb'`);
  await put("maps-art", { tmdb: { key: box.seal("tmdb-old-key", "settings\nmaps-art\ntmdb"), status: "rejected", added_at: at, checked_at: at } });
  await run(sql);
  assert.deepEqual((await row<{ state: unknown }>("source:themoviedb"))?.state, { problem: "bad_key", refused_at: at, connected_at: at, checked_at: at });
  assert.equal(await tmdbKeys.key(), null, "not used until a new one is added");

  // No TMDB key kept: nothing written.
  await qRaw(`DELETE FROM settings WHERE key = 'source:themoviedb'`);
  await put("maps-art", { tiles: { provider: "maptiler", key: "x", status: "working", added_at: at, checked_at: at } });
  await run(sql);
  assert.equal(await row("source:themoviedb"), null);
});
