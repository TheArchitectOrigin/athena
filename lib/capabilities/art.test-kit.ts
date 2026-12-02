/**
 * The art contract kit: what every art source's test runs, on made-up fixtures (sources/<id>/<id>.test.ts). It checks
 * the manifest says what it finds, each query gives the expected image on one of the source's image hosts, only the
 * source's own lookup hosts are asked, and a request that fails is an error (asked again later), never "no art".
 * fixtureKit is shared with the metadata and genres kits.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { artMetaProblems, artQueryKey, artQueryKind, hostListed, type ArtImplementation, type ArtMeta, type ArtQuery, type LookupKit } from "./art";

/** A made-up service's answer to one request, or null to fail it with a 503. */
export type LookupAnswer = (url: URL) => unknown | null;

/** A LookupKit that answers from fixtures, records every address asked and refuses hosts not on the list. */
export function fixtureKit(hosts: readonly string[], answer: LookupAnswer): { kit: LookupKit; urls: URL[]; strangers: string[] } {
  const urls: URL[] = [];
  const strangers: string[] = [];
  const kit: LookupKit = {
    async json<T>(raw: string | URL) {
      const u = new URL(String(raw));
      urls.push(u);
      if (u.protocol !== "https:" || !hosts.includes(u.hostname)) {
        strangers.push(u.hostname);
        throw Object.assign(new Error("not_allowed"), { status: 403 });
      }
      const body = answer(u);
      if (body === null) throw Object.assign(new Error("http 503"), { status: 503 });
      return JSON.parse(JSON.stringify(body)) as T;
    },
    fail: (status) => Object.assign(new Error(`http ${status}`), { status }),
  };
  return { kit, urls, strangers };
}

/** A manifest's lookup hosts: its hosts that aren't image hosts. */
export const lookupHostsOf = (m: { hosts: readonly string[]; capabilities: { art?: ArtMeta } }): string[] => m.hosts.filter((h) => !m.capabilities.art?.images.includes(h));

export interface ArtContractFixtures {
  manifest: { id: string; hosts: string[]; capabilities: { art?: ArtMeta } };
  implementation: ArtImplementation;
  answer: LookupAnswer;
  /** Each query and the image it should find (null: none). */
  cases: Array<{ query: ArtQuery; expect: string | null }>;
}

export function artContract(name: string, f: ArtContractFixtures): void {
  const meta = f.manifest.capabilities.art;

  test(`${name}: the manifest says what it finds and where its images are`, () => {
    assert.deepEqual(artMetaProblems(meta), []);
    for (const h of meta!.images) if (!h.startsWith(".")) assert.ok(f.manifest.hosts.includes(h), `${h} is in hosts`);
    assert.ok(lookupHostsOf(f.manifest).length || meta!.kinds.length, "it calls something");
  });

  test(`${name}: each query finds its image, on its own image hosts, asking only its own hosts`, async () => {
    for (const c of f.cases) {
      const kind = artQueryKind(c.query);
      assert.ok(kind && meta!.kinds.includes(kind), `${kind} is one of its kinds`);
      assert.ok(artQueryKey(c.query), "the query has a key");
      const { kit, strangers } = fixtureKit(lookupHostsOf(f.manifest), f.answer);
      const got = await f.implementation.image(c.query, kit);
      assert.deepEqual(strangers, []);
      assert.equal(got, c.expect, JSON.stringify(c.query));
      if (got) {
        const u = new URL(got);
        assert.equal(u.protocol, "https:");
        assert.ok(hostListed(u.hostname, meta!.images), `${u.hostname} is one of its image hosts`);
      }
    }
  });

  test(`${name}: a lookup that fails is an error, not "no art"`, async () => {
    for (const c of f.cases.filter((x) => x.expect)) {
      const { kit, urls } = fixtureKit(lookupHostsOf(f.manifest), () => null);
      let threw = false;
      await f.implementation.image(c.query, kit).catch(() => (threw = true));
      // A source that builds the image address without asking anything has nothing to fail.
      if (urls.length) assert.ok(threw, JSON.stringify(c.query));
    }
  });
}
