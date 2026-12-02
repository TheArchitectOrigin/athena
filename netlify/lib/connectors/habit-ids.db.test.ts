// The habits contract's one id scheme (`<day>:<id>`) on Postgres: a day Habitify or Todoist wrote before it, as
// `<id>:<day>`, keeps its id when the hourly check reads it again, so the day never gets the habit twice.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test netlify/lib/connectors/habit-ids.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Empties day_entries first.
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
}

test("a day written under the old habit ids keeps them; a new day takes the contract's", { skip: !url && "set ATHENA_TEST_DB_URL" }, async () => {
  const { qRaw, q } = await import("../../../lib/db");
  const { writeEntries } = await import("../../../lib/days");
  const { habitifyRows } = await import("../../../sources/habitify/recent");
  const { keepOldHabitIds } = await import("./media-sync");
  await qRaw(`DELETE FROM day_entries`);

  // Before the contract: 10 Nov under `<habit id>:<day>`.
  await writeEntries([{ date: "2026-11-10", entry: { kind: "habit", source: "habitify", external_id: "h1:2026-11-10", title: "Read", group: "habits" } }], { collection: "test" });

  const read = [...habitifyRows("2026-11-10", [{ habit_id: "h1", name: "Read", done: true }]), ...habitifyRows("2026-11-11", [{ habit_id: "h1", name: "Read", done: true }])];
  assert.deepEqual(read.map((e) => e.entry.external_id), ["2026-11-10:h1", "2026-11-11:h1"], "the contract's ids");
  const kept = await keepOldHabitIds(read);
  assert.deepEqual(kept.map((e) => e.entry.external_id), ["h1:2026-11-10", "2026-11-11:h1"], "the old day keeps its id, the new one takes the contract's");

  await writeEntries(kept, { collection: "test" });
  await writeEntries(await keepOldHabitIds(read), { collection: "test" });
  const rows = await q<{ date: string; n: string }>(`SELECT to_char(date, 'YYYY-MM-DD') AS date, count(*) AS n FROM day_entries WHERE source = 'habitify' GROUP BY date ORDER BY date`);
  assert.deepEqual(rows.map((r) => [r.date, Number(r.n)]), [["2026-11-10", 1], ["2026-11-11", 1]], "one Read a day, however often it's read");
});
