// Run: npx tsx --test sources/netflix/importer.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { importerContract } from "../../lib/capabilities/importer.test-kit";
import manifest from "./manifest";
import { netflixImporter } from "./importer";

// A made-up viewing activity CSV: invented titles only.
const csv = [
  "Title,Date",
  '"The Lantern Keepers: Season 1: The Long Night","04/11/2026"',
  '"The Lantern Keepers: Season 1: Pilot","03/11/2026"',
  '"Harbour of Glass","03/11/2026"',
  '"The Lantern Keepers: Season 1: Embers","28/10/2026"',
].join("\r\n");

test("Netflix's viewing activity: episodes and films watched, shows as watching and films as watched", async () => {
  const { days, records } = await importerContract({ manifest, importer: netflixImporter, files: [{ name: "NetflixViewingHistory.csv", text: csv }], ctx: { tz: "Europe/London", today: "2026-11-30", locale: "en-GB" } });
  assert.deepEqual(days.map((d) => d.day).sort(), ["2026-10-28", "2026-11-03", "2026-11-04"]);
  const library = records.flatMap((r) => r.library ?? []);
  assert.ok(library.some((w) => w.kind === "film" && w.title === "Harbour of Glass" && w.status === "done"));
  assert.ok(library.some((w) => w.kind === "tv" && w.title === "The Lantern Keepers" && w.status === "reading"));
});
