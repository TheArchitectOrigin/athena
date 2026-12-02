/**
 * The genres contract kit: what every genres source's test runs, on made-up fixtures. It checks the manifest's entry,
 * each artist's genres (lower case, strongest first), only the source's own hosts are asked, only the name is sent,
 * and a request that fails is an error (the artist stays due), never "no such artist".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { genresMetaProblems, type GenresImplementation, type GenresMeta } from "./genres";
import { fixtureKit, type LookupAnswer } from "./art.test-kit";

export interface GenresContractFixtures {
  manifest: { id: string; hosts: string[]; capabilities: { genres?: GenresMeta } };
  implementation: GenresImplementation;
  answer: LookupAnswer;
  cases: Array<{ artist: string; expect: string[] | null }>;
}

export function genresContract(name: string, f: GenresContractFixtures): void {
  test(`${name}: the manifest's genres entry`, () => {
    assert.deepEqual(genresMetaProblems(f.manifest.capabilities.genres), []);
  });

  test(`${name}: each artist's genres, asking only its own hosts with only the name`, async () => {
    for (const c of f.cases) {
      const { kit, strangers, urls } = fixtureKit(f.manifest.hosts, f.answer);
      const got = await f.implementation.artist(c.artist, kit);
      assert.deepEqual(strangers, []);
      assert.deepEqual(got, c.expect, c.artist);
      for (const g of got ?? []) assert.equal(g, g.toLowerCase());
      for (const u of urls) assert.ok([...u.searchParams.values()].some((v) => v.includes(c.artist)), "the artist's name is what's sent");
    }
  });

  test(`${name}: a lookup that fails is an error, not "no such artist"`, async () => {
    for (const c of f.cases) {
      const { kit } = fixtureKit(f.manifest.hosts, () => null);
      await assert.rejects(f.implementation.artist(c.artist, kit), c.artist);
    }
  });
}
