// Run: npx tsx --test lib/capabilities/appliances.test.ts
// The appliances contract: snapshots in neutral words only, and the registry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf } from "../../netlify/lib/sources";
import { applianceSnapshotProblem, appliancesCapabilityProblems, isRunning } from "./appliances";
import { isHomeProvider, isSealedSync } from "./home";
import "./appliances.server";

test("a snapshot is in the contract's words, never a vendor's", () => {
  const ok = { id: "a1", name: "", type: "Washer", brand: "Siemens", connected: true, state: "running" };
  assert.equal(applianceSnapshotProblem(ok), null);
  assert.match(applianceSnapshotProblem({ ...ok, state: "Run" })!, /not the source's own word/);
  assert.match(applianceSnapshotProblem({ ...ok, connected: false })!, /offline/);
  assert.match(applianceSnapshotProblem({ ...ok, detail: "broken" })!, /detail/);
  assert.match(applianceSnapshotProblem({ ...ok, remaining_s: 1.5 })!, /seconds/);
  assert.equal(isRunning("paused"), true);
  assert.equal(isRunning("idle"), false);
  assert.deepEqual(appliancesCapabilityProblems({ hub: true }), ["capabilities.appliances: unknown field hub"]);
});

test("every appliance source in the registry implements appliances and is read by Home, never sealed with money", () => {
  const ids = SOURCE_MANIFESTS.filter((m) => m.connections.some((c) => (c.provides as readonly string[]).includes("appliances"))).map((m) => m.id);
  assert.ok(ids.length);
  for (const id of ids) {
    assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === id), "appliances"), `${id}: sources/${id}/server.ts implements appliances`);
    assert.ok(isHomeProvider(id));
    assert.equal(isSealedSync(id), false, `${id}: its tools aren't the money sync's`);
  }
  for (const s of SOURCE_SERVERS) if (capabilityOf(s, "appliances")) assert.ok(ids.includes(s.id), `${s.id} implements appliances without providing it`);
});
