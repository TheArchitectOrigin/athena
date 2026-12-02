// Run: npx tsx --test sources/tfl/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { tflImporter } from "./importer";

const text = readFileSync(join(import.meta.dirname, "../../lib/fixtures/backfill/tfl.csv"), "utf8");

test("TfL's journey history: journeys in the day's commute group, charges left on the device", async () => {
  const { days, records } = await importerContract({ manifest, importer: tflImporter, files: [{ name: "journey-history.csv", text }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  const i = days.findIndex((d) => d.day === "2026-11-03");
  assert.equal(records[i].entries?.length, 3);
  assert.ok(records.flatMap((r) => r.entries ?? []).every((e) => e.group === "commute" && !/2\.80|£/.test(JSON.stringify(e))));
});
