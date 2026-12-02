// The Life log recipe and the manifests that name its rules (lifeLog.rule).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import { lifeLogPrompt, RECIPE_PROMPTS } from "./recipes";

test("every manifest's lifeLog.rule starts a rule in the Life log recipe, and goes once the source is written whole", () => {
  const lines = RECIPE_PROMPTS["life-log"].split("\n");
  for (const m of SOURCE_MANIFESTS) {
    if (!m.lifeLog?.rule) continue;
    const start = `   - ${m.lifeLog.rule}:`;
    assert.ok(lines.some((l) => l.startsWith(start)), `${m.id}: no rule starts "${start}"`);
    assert.ok(!lifeLogPrompt(new Set([m.id]), new Set(), new Set([m.id])).includes(start), `${m.id}: its rule stays`);
  }
});
