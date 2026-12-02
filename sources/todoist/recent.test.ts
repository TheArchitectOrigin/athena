// Todoist's hourly check, faked at its own tools (netlify/lib/connectors/recent-test-kit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { all, ctx, fake, NOW } from "../../netlify/lib/connectors/recent-test-kit";
import { todoistRecent } from "./recent";

test("Todoist: routines done only", async () => {
  const td = fake((_n, a) => ({ items: [{ date: a.date, task_id: "t9", name: "Stretch", at: "2026-11-12T07:00:00Z", recurring: true, done: true }] }));
  const t = await all(todoistRecent, td)[0].read(NOW - 3600_000, ctx());
  assert.deepEqual(td.calls.map((c) => [c.name, c.args]), [["routines_on", { date: "2026-11-12" }]]);
  assert.deepEqual(t.entries[0], { date: "2026-11-12", entry: { kind: "habit", source: "todoist", external_id: "2026-11-12:t9", title: "Stretch", group: "habits", at: "2026-11-12T07:00:00Z" } });
});
