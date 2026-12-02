// Run: npx tsx --test sources/apple-music/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { appleMusicImporter } from "./importer";

const dir = join(import.meta.dirname, "../../lib/fixtures/apple-music");
const files = ["play-activity.csv", "Apple Music - Play History Daily Tracks.csv"].map((name) => ({ name, text: readFileSync(join(dir, name), "utf8") }));

test("Apple Music's play activity: each song a day as a listened entry, <day>:<track key>", async () => {
  const { days, records } = await importerContract({ manifest, importer: appleMusicImporter, files, ctx: { tz: "Europe/London", today: "2026-11-30" } });
  assert.equal(days[0].day, "2026-03-14");
  const [first] = records[0].entries ?? [];
  assert.equal(first.kind, "listened");
  assert.match(first.external_id, /^2026-03-14:t[0-9a-z]{7}$/);
  assert.equal(first.count, 2, "the day's two plays, once");
});
