// Run: npx tsx --test sources/goodreads/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { goodreadsImporter } from "./importer";

const text = readFileSync(join(import.meta.dirname, "../../lib/fixtures/goodreads-library.csv"), "utf8");

test("Goodreads' library: finished books on their day, every book into Watch & read with its stars", async () => {
  const { records } = await importerContract({ manifest, importer: goodreadsImporter, files: [{ name: "goodreads_library_export.csv", text }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  const library = records.flatMap((r) => r.library ?? []);
  assert.ok(library.every((b) => b.kind === "book" && /^book:\d+$/.test(b.external_id ?? "")));
  assert.ok(library.some((b) => b.status === "done" && b.rating === 5));
});
