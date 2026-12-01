// Life admin renewals' source and switch on real Postgres (migrations 0099 and 0100): the migrations run twice,
// source_id is written once by Athena and refused in any other shape, the renewal's own switch survives a save, a
// moved date or a switch turned off closes Due soon's cards, and signals are kept as pending Team events.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/asset-source.db.test.ts
// Skipped without ATHENA_TEST_DB_URL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
}
const skip = !url && "set ATHENA_TEST_DB_URL";
const migration = (name: string) => readFileSync(new URL(`../netlify/database/migrations/${name}/migration.sql`, import.meta.url), "utf8");

test("0099 and 0100 run twice, and the checks hold", { skip }, async () => {
  const { qRaw } = await import("./db");
  for (const name of ["0099_asset-source", "0100_signal-events"]) for (let i = 0; i < 2; i++) for (const sql of migration(name).split(/;\s*$/m).map((x) => x.replace(/^\s*--.*$/gm, "").trim()).filter(Boolean)) await qRaw(sql);
  for (const bad of ["DVLA", "dvsa-mot", "a", "dvla1"]) await assert.rejects(qRaw(`INSERT INTO assets (name, source_id) VALUES ('x', $1)`, [bad]), /assets_source_id_format/, bad);
  const [row] = await qRaw<{ notify: boolean; source_id: string | null }>(`INSERT INTO assets (name) VALUES ('x') RETURNING notify, source_id`);
  assert.deepEqual(row, { notify: true, source_id: null });
  await qRaw(`DELETE FROM assets WHERE name = 'x'`);
  await assert.rejects(qRaw(`INSERT INTO team_events (kind) VALUES ('nonsense')`), /team_events_kind_check/);
  await qRaw(`INSERT INTO team_events (kind) VALUES ('signal')`);
  await qRaw(`DELETE FROM team_events WHERE kind = 'signal'`);
});

test("source_id is written once by a sync; the switch survives a save; a new date or the switch off closes Due soon's cards", { skip }, async () => {
  const { upsertAsset, getAsset, listRenewals } = await import("./memory");
  const { recordNudge } = await import("./proactive/store");
  const { qRaw } = await import("./db");
  const a = await upsertAsset({ name: "Blue Ford MOT", kind: "vehicle", renews_on: "2026-12-31", remind_days_before: [30, 7, 0], source_id: "dvla" });
  try {
    assert.equal(a.source_id, "dvla");
    assert.equal(a.notify, true);
    await assert.rejects(upsertAsset({ name: "Bad", source_id: "DVLA" }), /source_id/);
    // A save that doesn't mention it leaves the source alone; the switch saves and reads back.
    const off = await upsertAsset({ id: a.id, notes: "Booked in", notify: false });
    assert.equal(off.source_id, "dvla");
    assert.equal(off.notify, false);
    assert.equal((await getAsset(a.id))!.notify, false);
    assert.equal((await listRenewals(60, "2026-12-01")).find((r) => r.asset.id === a.id)?.asset.notify, false);
    await upsertAsset({ id: a.id, notify: true });

    const nudge = { rule: "source:dvla:dues" as const, title: "MOT is due in 30 days", body: "", why: [], context: "", prompt: "", about: [], actions: [], expires_at: "2027-01-01T00:00:00Z" };
    await recordNudge({ ...nudge, key: `due:${a.id}:2026-12-31:30` }, "2026-12-01");
    const live = async () => (await qRaw<{ n: number }>(`SELECT count(*)::int AS n FROM nudges WHERE key LIKE $1 AND dismissed_at IS NULL`, [`due:${a.id}:%`]))[0].n;
    assert.equal(await live(), 1);
    await upsertAsset({ id: a.id, notes: "Same date" });
    assert.equal(await live(), 1, "nothing about the date changed");
    await upsertAsset({ id: a.id, renews_on: "2027-12-31" });
    assert.equal(await live(), 0, "renewed: the old card goes");
    await recordNudge({ ...nudge, key: `due:${a.id}:2027-12-31:30` }, "2027-12-01");
    await upsertAsset({ id: a.id, notify: false });
    assert.equal(await live(), 0, "switched off: its card goes");
  } finally {
    await qRaw(`DELETE FROM nudges WHERE key LIKE $1`, [`due:${a.id}:%`]);
    await qRaw(`DELETE FROM assets WHERE id = $1`, [a.id]);
  }
});

test("a signal is a pending Team event until it's gone out; the same key twice is one", { skip }, async () => {
  const { dbSignalPorts, signalWith } = await import("./proactive/signals");
  const { qRaw } = await import("./db");
  const key = `pay-up:Zz${Date.now()}:2026-12-01`;
  try {
    const ports = await dbSignalPorts();
    const s = { rule: "cap:transactions:price_rise" as const, key, title: "Zzflix costs more now", body: "Open Money.", why: [], url: "/#/money", sources: ["monzo"], expires_at: "2026-12-09T00:00:00Z" };
    assert.equal(await signalWith(ports, s), true);
    assert.equal(await signalWith(await dbSignalPorts(), s), false);
    const [ev] = await qRaw<{ facets: unknown }>(`SELECT facets FROM team_events WHERE kind = 'signal' ORDER BY id DESC LIMIT 1`);
    assert.ok(!JSON.stringify(ev.facets).includes("Zzflix"), "sealed in the database");
    assert.deepEqual((await ports.pending()).filter((x) => x.key === key).map((x) => x.title), ["Zzflix costs more now"]);
    await ports.drop(key);
    assert.equal((await ports.pending()).filter((x) => x.key === key).length, 0);
  } finally {
    await qRaw(`DELETE FROM reminder_log WHERE key LIKE $1`, [`%${key}`]);
    await qRaw(`DELETE FROM team_events WHERE kind = 'signal'`);
  }
});
