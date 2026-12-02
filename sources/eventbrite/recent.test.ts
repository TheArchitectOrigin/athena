// Eventbrite's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake } from "../../netlify/lib/connectors/recent-test-kit";
import { eventbriteRows } from "./backfill";
import { eventbriteRecent } from "./recent";

test("Eventbrite: the history load's own mapper and ids; past orders read two days further back, nothing still to come", async () => {
  const order = (id: string, date: string) => ({ order_id: id, event: "Gig", date, time: "19:00", venue: "The Hall", town: "Leeds", link: "https://www.eventbrite.co.uk/e/1" });
  const eb = fake(() => ({ items: [order("o1", "2026-11-11"), order("o2", "2026-11-14")] }));
  const e = await all(eventbriteRecent, eb)[0].read(Date.parse("2026-11-12T08:00:00Z"), ctx());
  assert.deepEqual(eb.calls[0].args, { when: "past", after: "2026-11-10T08:00:00.000Z" });
  assert.deepEqual(e.entries, eventbriteRows([order("o1", "2026-11-11")]).entries);
});
