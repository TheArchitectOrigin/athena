// Run: npx tsx --test sources/overcast/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { overcastImporter } from "./importer";

const text = readFileSync(join(import.meta.dirname, "../../lib/fixtures/backfill/overcast.opml"), "utf8");

test("Overcast's OPML: each episode played, on its day, under ep:<id>", async () => {
  const { days, records } = await importerContract({ manifest, importer: overcastImporter, files: [{ name: "overcast.opml", text }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  assert.deepEqual(days.map((d) => d.day), ["2026-11-02", "2026-11-03"]);
  const entries = records.flatMap((r) => r.entries ?? []);
  assert.ok(entries.every((e) => e.kind === "listened" && /^ep:\d+$/.test(e.external_id)));
});
