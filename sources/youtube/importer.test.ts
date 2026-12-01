// Run: npx tsx --test sources/youtube/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { youtubeImporter } from "./importer";

const text = readFileSync(join(import.meta.dirname, "../../lib/fixtures/takeout-watch-history.json"), "utf8");

test("YouTube's Takeout history: one entry per video a day; YouTube Music plays as listened", async () => {
  const { days, records } = await importerContract({ manifest, importer: youtubeImporter, files: [{ name: "watch-history.json", text }], ctx: { tz: "Europe/London", today: "2026-11-30" } });
  const i = days.findIndex((d) => d.day === "2026-07-03");
  const entries = records[i].entries ?? [];
  assert.ok(entries.some((e) => e.external_id === "2026-07-03:aaaaaaaaaa1" && e.kind === "watched"));
  assert.ok(entries.some((e) => e.external_id === "2026-07-03:dddddddddd4" && e.kind === "listened"));
});
