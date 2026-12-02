// Run: npx tsx --test sources/iplayer/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { iplayerImporter } from "./importer";

const dir = join(import.meta.dirname, "../../lib/fixtures/iplayer");
const files = ["iPlayer Viewing History.csv", "Account Information.csv"].map((name) => ({ name, text: readFileSync(join(dir, name), "utf8") }));

test("iPlayer's viewing history: programmes as watched entries, series and films into Watch & read", async () => {
  const { records } = await importerContract({ manifest, importer: iplayerImporter, files, ctx: { tz: "Europe/London", today: "2026-11-30" } });
  const library = records.flatMap((r) => r.library ?? []);
  assert.ok(library.some((w) => w.kind === "film" && w.status === "done"));
  assert.ok(library.some((w) => w.kind === "tv" && w.status === "reading"));
  assert.ok(records.flatMap((r) => r.entries ?? []).every((e) => e.kind === "watched"));
});
