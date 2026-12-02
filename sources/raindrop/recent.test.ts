// Raindrop.io's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake } from "../../netlify/lib/connectors/recent-test-kit";
import { raindropRows } from "./backfill";
import { raindropRecent } from "./recent";

test("Raindrop: the history load's own mapper and ids", async () => {
  const bookmark = { id: "901", title: "Slow web", site: "example.com", link: "https://example.com/slow", collection: "Reading", saved_on: "2026-11-12", time: "09:00", excerpt: "someone else's words" };
  const rd = fake(() => ({ items: [bookmark] }));
  const r = await all(raindropRecent, rd)[0].read(Date.parse("2026-11-12T08:00:00Z"), ctx());
  assert.deepEqual(r.entries, raindropRows([bookmark]).entries);
  assert.equal(r.entries[0].entry.external_id, "raindrop:901");
  assert.deepEqual(rd.calls[0].args, { after: "2026-11-12T08:00:00.000Z", limit: 50 });
});
