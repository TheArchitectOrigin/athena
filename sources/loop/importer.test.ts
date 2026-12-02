// Run: npx tsx --test sources/loop/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { loopImporter } from "./importer";

/** The made-up export folder as the zip's entries ("001 Meditate/Checkmarks.csv"). */
function zip(dir: string, prefix = ""): Array<{ name: string; text: string }> {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? zip(join(dir, n), `${prefix}${n}/`) : [{ name: `${prefix}${n}`, text: readFileSync(join(dir, n), "utf8") }]));
}

test("Loop's export: habits on their days, under the habits contract", async () => {
  const { days, records } = await importerContract({ manifest, importer: loopImporter, files: zip(join(import.meta.dirname, "../../lib/fixtures/backfill/loop")), ctx: { tz: "Europe/London", today: "2026-11-30" } });
  assert.equal(days[0].day, "2026-10-30");
  const first = records[0].entries ?? [];
  assert.deepEqual(first.map((e) => e.external_id), ["2026-10-30:read", "2026-10-30:run"]);
  assert.ok(first.every((e) => e.kind === "habit" && e.source === "loop"));
});
