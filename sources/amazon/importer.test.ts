// Run: npx tsx --test sources/amazon/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { amazonImporter } from "./importer";

/** The made-up export's files, by their paths in the zip ("Audible.Listening/Audible.Listening.csv"). */
function zip(dir: string, prefix = ""): Array<{ name: string; text: string }> {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? zip(join(dir, n), `${prefix}${n}/`) : [{ name: `${prefix}${n}`, text: readFileSync(join(dir, n), "utf8") }]));
}

test("Amazon's export: Kindle reading, Audible listening and Prime Video watching, <day>:<ASIN>", async () => {
  const files = zip(join(import.meta.dirname, "../../lib/fixtures/amazon/src"));
  const { records } = await importerContract({ manifest, importer: amazonImporter, files, ctx: { tz: "Europe/London", today: "2026-11-30", locale: "en-GB" } });
  const entries = records.flatMap((r) => r.entries ?? []);
  assert.deepEqual([...new Set(entries.map((e) => e.source))].sort(), ["audible", "kindle", "prime_video"]);
  assert.ok(entries.some((e) => e.source === "kindle" && e.kind === "read"));
  assert.ok(entries.some((e) => e.source === "prime_video" && e.kind === "watched"));
  assert.ok(entries.every((e) => /^\d{4}-\d{2}-\d{2}:/.test(e.external_id)));
});
