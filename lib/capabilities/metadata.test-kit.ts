/**
 * The metadata contract kit: what every metadata source's test runs, on made-up fixtures. It checks the manifest says
 * what it knows, each query reads as the expected WatchMeta (already tidied by readMeta), only the source's own hosts
 * are asked, and a request that fails is an error (the item stays due), never "nothing known".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readMeta, type WatchMeta } from "../watch-meta";
import { metadataMetaProblems, type MetadataImplementation, type MetadataMeta, type MetadataQuery } from "./metadata";
import type { ArtMeta } from "./art";
import { fixtureKit, lookupHostsOf, type LookupAnswer } from "./art.test-kit";

export interface MetadataContractFixtures {
  manifest: { id: string; hosts: string[]; capabilities: { metadata?: MetadataMeta; art?: ArtMeta } };
  implementation: MetadataImplementation;
  answer: LookupAnswer;
  cases: Array<{ query: MetadataQuery; expect: WatchMeta | null }>;
}

export function metadataContract(name: string, f: MetadataContractFixtures): void {
  test(`${name}: the manifest says what it knows`, () => {
    assert.deepEqual(metadataMetaProblems(f.manifest.capabilities.metadata), []);
  });

  test(`${name}: each title reads as WatchMeta, asking only its own hosts`, async () => {
    for (const c of f.cases) {
      assert.ok(f.manifest.capabilities.metadata!.kinds.includes(c.query.kind), `${c.query.kind} is one of its kinds`);
      const { kit, strangers } = fixtureKit(lookupHostsOf(f.manifest), f.answer);
      const got = await f.implementation.about(c.query, kit);
      assert.deepEqual(strangers, []);
      assert.deepEqual(got, c.expect, c.query.title);
      if (got) assert.deepEqual(readMeta(got), got, "already tidied");
    }
  });

  test(`${name}: a lookup that fails is an error, not "nothing known"`, async () => {
    for (const c of f.cases) {
      const { kit } = fixtureKit(lookupHostsOf(f.manifest), () => null);
      await assert.rejects(f.implementation.about(c.query, kit), c.query.title);
    }
  });
}
