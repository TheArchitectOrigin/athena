// Run: npx tsx --test sources/daylio/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { daylioImporter } from "./importer";

const text = readFileSync(join(import.meta.dirname, "../../lib/fixtures/backfill/daylio.csv"), "utf8");

test("Daylio's export: activities as habits, with the day's mood and notes", async () => {
  const { days, records } = await importerContract({ manifest, importer: daylioImporter, files: [{ name: "daylio_export.csv", text }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  const i = days.findIndex((d) => d.day === "2026-11-02");
  assert.equal(records[i].mood?.mood, 5);
  assert.deepEqual(records[i].entries?.map((e) => e.external_id), ["2026-11-02:gym", "2026-11-02:reading"]);
});
