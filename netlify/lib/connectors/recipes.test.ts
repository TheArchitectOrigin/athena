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

test("step 3's rules come from the manifests (lifeLog.step): one line per heading, each in its place", () => {
  const steps = SOURCE_MANIFESTS.flatMap((m) => (m.lifeLog?.step ? [{ id: m.id, ...m.lifeLog.step }] : []));
  const orders = new Set<number>();
  for (const s of steps) {
    assert.ok(!orders.has(s.order), `${s.id}: order ${s.order} is taken`);
    orders.add(s.order);
    assert.ok(RECIPE_PROMPTS["life-log"].includes(`\n   - ${s.text}\n`), `${s.id}: its step is in the recipe`);
  }
  for (const m of SOURCE_MANIFESTS) {
    const rule = m.lifeLog?.rule;
    if (!rule) continue;
    const carriers = SOURCE_MANIFESTS.filter((x) => x.lifeLog?.rule === rule && x.lifeLog.step);
    assert.equal(carriers.length, 1, `"${rule}": one source carries its line`);
    assert.ok(carriers[0].lifeLog!.step!.text.startsWith(`${rule}:`), `"${rule}": its line starts with the heading`);
  }
  const listed = RECIPE_PROMPTS["life-log"].split("\n").filter((l) => l.startsWith("   - "));
  const sorted = [...steps].sort((a, b) => a.order - b.order).map((s) => `   - ${s.text}`);
  assert.deepEqual(listed.filter((l) => sorted.includes(l)), sorted, "in their order");
});
