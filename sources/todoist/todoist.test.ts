// Todoist's routines against the habits contract (lib/capabilities/plays.test-kit.ts), on made-up tasks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const done: Record<string, unknown[]> = {
  "2026-11-11": [{ task_id: "t-100", name: "Water the made-up plants", at: "2026-11-11T08:30:00Z" }],
  "2026-11-12": [{ task_id: "t-100", name: "Water the made-up plants", at: "2026-11-12T08:45:00Z" }, { task_id: "t-200", name: "An invented stretch" }],
};

test("Todoist: routines done that day as habit entries under <day>:<task id>, never a skip, under the contract", async () => {
  const { recent } = await playsContract({ manifest, server, tools: (_name, args) => ({ items: done[String(args.date)] ?? [] }) });
  assert.deepEqual(recent.entries.map((e) => e.entry.external_id), ["2026-11-11:t-100", "2026-11-12:t-100", "2026-11-12:t-200"]);
  assert.ok(recent.entries.every((e) => e.entry.kind === "habit" && e.entry.count === undefined), "Todoist can't say what was missed");
});
