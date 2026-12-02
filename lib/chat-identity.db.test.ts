// Chat handles as identities (0105_chat-identity), on Postgres with every migration applied: a handle saved before
// 0105 under its service's key still reads, matches and dedupes as a chat handle; the migration runs twice; and a
// made-up second chat service's handles work with no change to core.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/chat-identity.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Uses fixed test keys; empties identities and people first.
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
const MIGRATION = readFileSync(join(import.meta.dirname, "../netlify/database/migrations/0105_chat-identity/migration.sql"), "utf8");

test("a handle saved before 0105 reads, matches and dedupes as a chat handle", { skip }, async () => {
  const { qRaw, sealer, upsertPerson } = await import("./db");
  const M = await import("./memory");
  for (const t of ["identities", "people"]) await qRaw(`DELETE FROM ${t}`);
  const priya = await upsertPerson({ name: "Priya Shah" });
  const sam = await upsertPerson({ name: "Sam Rivers" });

  // Saved as before 0105: the service's key as the kind, no source, indexed under that key.
  const s = await sealer();
  await qRaw(`ALTER TABLE identities DROP CONSTRAINT identities_kind_check`);
  await qRaw(`INSERT INTO identities (person_id, kind, value, value_bidx) VALUES ($1, 'slack', $2, $3)`, [priya.id, s.text("priya"), s.index("chat:slack", "priya")]);
  // 0105, twice: the old handle gets its source, and nothing else changes.
  await qRaw(MIGRATION);
  await qRaw(MIGRATION);
  const [row] = await qRaw<{ kind: string; source: string }>(`SELECT kind, source FROM identities WHERE person_id = $1`, [priya.id]);
  assert.deepEqual({ ...row }, { kind: "slack", source: "slack" });

  // It reads as a chat handle, and it's found by its handle.
  assert.deepEqual((await M.listIdentities(priya.id)).map((i) => [i.kind, i.source, i.value]), [["chat", "slack", "priya"]]);
  const found = await M.resolvePerson({ chat: { source: "slack", handle: "@Priya" } });
  assert.deepEqual(found.map((f) => [f.person.name, f.matched_on]), [["Priya Shah", "chat"]]);

  // The same handle again is the same identity; on someone else it's refused, by the service's name.
  const again = await M.addIdentity({ person_id: priya.id, kind: "chat", source: "slack", value: "@priya" });
  assert.equal(again.kind, "chat");
  await assert.rejects(M.addIdentity({ person_id: sam.id, kind: "chat", source: "slack", value: "priya" }), /That Slack handle already belongs to Priya Shah/);
  // The service's key as the kind, as the MCP tool and old clients send it, is a chat handle too.
  const byKey = await M.addIdentity({ person_id: sam.id, kind: "slack", value: "@Sam" });
  assert.deepEqual([byKey.kind, byKey.source, byKey.value], ["chat", "slack", "sam"]);
  const [stored] = await qRaw<{ kind: string; source: string }>(`SELECT kind, source FROM identities WHERE id = $1`, [byKey.id]);
  assert.deepEqual({ ...stored }, { kind: "chat", source: "slack" });

  // An email with the same text isn't a handle: kinds don't mix.
  assert.deepEqual(await M.resolvePerson({ email: "priya" }), []);
  // A chat handle with no service, or an unknown one, is refused.
  await assert.rejects(M.addIdentity({ person_id: sam.id, kind: "chat", value: "sam2" }), /needs a kind/);
  await assert.rejects(M.addIdentity({ person_id: sam.id, kind: "chat", source: "nowhere", value: "sam2" }), /needs a kind/);
  // The table refuses one too.
  await assert.rejects(qRaw(`INSERT INTO identities (person_id, kind, value) VALUES ($1, 'chat', 'x')`, [sam.id]));
  for (const t of ["identities", "people"]) await qRaw(`DELETE FROM ${t}`);
});

test("a made-up second chat service's handles are saved, matched and kept apart with no change to core", { skip }, async () => {
  const { qRaw, upsertPerson } = await import("./db");
  const M = await import("./memory");
  const { useChatManifests } = await import("./capabilities/chat");
  const slack = (await import("../sources/slack/manifest")).default;
  const holler = {
    id: "holler-box",
    label: "Hollerbox",
    capabilities: { chat: { handleHint: "Their Hollerbox name", normalise: (r: string) => r.trim().replace(/^~/, "").toLowerCase(), display: (v: string) => `~${v}`, sampleHandle: "sam" } },
  };
  const undo = useChatManifests([slack, holler]);
  try {
    for (const t of ["identities", "people"]) await qRaw(`DELETE FROM ${t}`);
    const tom = await upsertPerson({ name: "Tom Hale" });
    const elena = await upsertPerson({ name: "Elena Osei" });
    const made = await M.addIdentity({ person_id: tom.id, kind: "chat", source: "holler_box", value: "~TomH" });
    assert.deepEqual([made.kind, made.source, made.value], ["chat", "holler_box", "tomh"]);
    // The same name on another service is someone else's handle there.
    await M.addIdentity({ person_id: elena.id, kind: "chat", source: "slack", value: "tomh" });
    assert.deepEqual((await M.resolvePerson({ chat: { source: "holler_box", handle: "~tomh" } })).map((f) => f.person.name), ["Tom Hale"]);
    assert.deepEqual((await M.resolvePerson({ chat: { source: "slack", handle: "tomh" } })).map((f) => f.person.name), ["Elena Osei"]);
    assert.deepEqual((await M.listIdentities(tom.id)).map((i) => [i.kind, i.source, i.value]), [["chat", "holler_box", "tomh"]]);
    for (const t of ["identities", "people"]) await qRaw(`DELETE FROM ${t}`);
  } finally {
    undo();
  }
});
