// Run: npx tsx --test sources/bearable/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { bearableImporter } from "./importer";

const text = readFileSync(join(import.meta.dirname, "../../lib/fixtures/backfill/bearable.csv"), "utf8");

test("Bearable's export: factors as habits; symptoms and energy as health, never as entries", async () => {
  const { days, records } = await importerContract({ manifest, importer: bearableImporter, files: [{ name: "bearable-export.csv", text }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  const i = days.findIndex((d) => d.day === "2026-11-03");
  assert.deepEqual(records[i].health, { energy: 4, symptoms: [{ name: "Headache", severity: 2 }] });
  assert.ok(records.flatMap((r) => r.entries ?? []).every((e) => e.kind === "habit" && !/headache|irritability/i.test(e.title)));
});
