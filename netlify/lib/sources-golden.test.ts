// Moving presets and adapters into sources/ changes nothing the directory or the connectors can see (sources-golden.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { golden } from "./sources-golden";

test("the directory, adapter routing, tools and history loads are as recorded", () => {
  const recorded = JSON.parse(readFileSync(new URL("./sources-golden.json", import.meta.url), "utf8"));
  const now = JSON.parse(JSON.stringify(golden()));
  assert.deepEqual(now.presets.map((p: { id: string }) => p.id), recorded.presets.map((p: { id: string }) => p.id), "directory order");
  assert.deepEqual(now.routes, recorded.routes, "adapter routing and tools");
  assert.deepEqual(now.historyLoads, recorded.historyLoads, "history loads");
  assert.deepEqual(now.presets, recorded.presets, "preset fields");
});
