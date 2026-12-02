/**
 * The appliances contract kit: what every appliance source's test runs, on made-up fixtures. A source's test calls
 * appliancesContract once; the kit checks its manifest, reads the account the way the 15-minute look does, checks
 * every snapshot is in the contract's words (never the vendor's), and checks that a refused read fails rather than
 * looking like a home with no appliances.
 *
 * The kit uses the test file's own network stub (fixtures() and refused() set what it answers) and adds a guard:
 * a call to any host the manifest doesn't list fails the test.
 */
import type { AppliancesImplementation } from "./appliances.server";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Connector, ConnectorSecrets } from "../connectors";
import type { SourceManifest } from "../sources/types";
import { applianceSnapshotProblem, appliancesCapabilityProblems, type ApplianceSnapshot } from "./appliances";

export interface AppliancesContractFixtures {
  manifest: Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities">;
  implementation: AppliancesImplementation;
  connector: Pick<Connector, "id" | "url" | "provider">;
  secrets: () => ConnectorSecrets;
  fixtures(): void;
  refused(): void;
  /** What each appliance should read as: its id and the fields to check. */
  expect: Array<Pick<ApplianceSnapshot, "id"> & Partial<ApplianceSnapshot>>;
}

async function guarded<T>(hosts: readonly string[], fn: () => Promise<T>): Promise<{ value: T; strangers: string[] }> {
  const inner = globalThis.fetch;
  const strangers: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (!hosts.includes(url.hostname)) {
      strangers.push(url.hostname);
      throw new Error(`${url.hostname} isn't in the manifest's hosts`);
    }
    return inner(input, init);
  }) as typeof fetch;
  try {
    return { value: await fn(), strangers };
  } finally {
    globalThis.fetch = inner;
  }
}

export function appliancesContract(name: string, f: AppliancesContractFixtures): void {
  test(`${name}: the manifest says it provides appliances`, () => {
    assert.deepEqual(appliancesCapabilityProblems(f.manifest.capabilities.appliances), []);
    assert.ok(f.manifest.connections.some((c) => (c.provides as string[]).includes("appliances")), "a connection provides appliances");
  });

  test(`${name}: every appliance reads in the contract's words, the same twice, from its own hosts`, async () => {
    f.fixtures();
    const { value, strangers } = await guarded(f.manifest.hosts, async () => ({ first: await f.implementation.read(f.connector, f.secrets()), again: await f.implementation.read(f.connector, f.secrets()) }));
    assert.deepEqual(strangers, [], "only the manifest's hosts are called");
    for (const a of value.first) assert.equal(applianceSnapshotProblem(a), null, JSON.stringify(a));
    assert.equal(new Set(value.first.map((a) => a.id)).size, value.first.length, "each id once");
    assert.deepEqual(value.again, value.first, "read twice, the same");
    for (const want of f.expect) {
      const got = value.first.find((a) => a.id === want.id);
      assert.ok(got, `${want.id} is read`);
      for (const [k, v] of Object.entries(want)) assert.deepEqual(got![k as keyof ApplianceSnapshot], v, `${want.id}: ${k}`);
    }
  });

  test(`${name}: a refused read fails; it never looks like a home with no appliances`, async () => {
    f.refused();
    const { strangers } = await guarded(f.manifest.hosts, () => assert.rejects(f.implementation.read(f.connector, f.secrets())));
    assert.deepEqual(strangers, []);
  });
}
