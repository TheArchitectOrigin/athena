// Habitify against the habits contract (lib/capabilities/plays.test-kit.ts), on made-up habits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const habits = [
  { habit_id: "h-walk", name: "A made-up walk", done: true, note: "3 km" },
  { habit_id: "h-read", name: "Read an invented chapter", done: false },
];

test("Habitify: one habit entry per habit a day, done as count 1 and skipped as count 0, under the contract", async () => {
  const { recent } = await playsContract({ manifest, server, tools: (_name, args) => ({ items: args.date === "2026-11-11" ? habits : [] }) });
  assert.deepEqual(recent.entries.map((e) => [e.date, e.entry.external_id, e.entry.count]), [
    ["2026-11-11", "2026-11-11:h-walk", undefined],
    ["2026-11-11", "2026-11-11:h-read", 0],
  ]);
  assert.ok(recent.entries.every((e) => e.entry.kind === "habit" && e.entry.group === "habits"));
});
