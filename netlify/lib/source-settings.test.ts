// Source settings and services, the server half: every source that offers a service implements it, and every select
// whose choices come from the server has a source that lists them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { providersOf, SERVICE_IDS } from "../../lib/source-settings";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf, type CapabilityImplementations } from "./sources";

test("every source that offers a service implements it, and lists what its selects offer", () => {
  for (const service of SERVICE_IDS)
    for (const m of providersOf(SOURCE_MANIFESTS, service))
      assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === m.id), service as keyof CapabilityImplementations), `${m.id}: sources/${m.id}/server.ts implements ${service}`);
  for (const m of SOURCE_MANIFESTS)
    for (const f of m.settings ?? [])
      if (f.kind === "select" && f.options === "server") assert.ok(SOURCE_SERVERS.find((s) => s.id === m.id)?.settings?.options?.[f.id], `${m.id}: its server lists ${f.id}'s choices`);
});
