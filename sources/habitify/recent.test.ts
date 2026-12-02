// Habitify's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake, NOW } from "../../netlify/lib/connectors/recent-test-kit";
import { habitifyRecent } from "./recent";

test("Habitify: done or not as count 1 or 0 with its note", async () => {
  const hb = fake((_n, a) => ({ items: [{ date: a.date, habit_id: "h1", name: "Read", done: true }, { date: a.date, habit_id: "h2", name: "Water", done: false, note: "3 of 5 glasses" }] }));
  const r = await all(habitifyRecent, hb)[0].read(NOW - 3600_000, ctx());
  assert.deepEqual(r.entries, [
    { date: "2026-11-12", entry: { kind: "habit", source: "habitify", external_id: "2026-11-12:h1", title: "Read", group: "habits" } },
    { date: "2026-11-12", entry: { kind: "habit", source: "habitify", external_id: "2026-11-12:h2", title: "Water", count: 0, group: "habits", note: "3 of 5 glasses" } },
  ]);
});
