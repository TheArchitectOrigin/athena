/**
 * The parcels contract kit: what every carrier's test runs (sources/<id>/<id>.test.ts). It checks the manifest says
 * what a carrier needs, that its own name finds it, that its link for a sample number is the page expected (per
 * country, for a carrier with a page per country), that the link is https and keeps the number whole, and that a
 * number of its shape is its own.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { carrierKey, carriersIn, cleanTrackingNumber, parcelsCapabilityProblems } from "./parcels";
import type { SourceManifest } from "../sources/types";

export interface CarrierContractFixtures {
  /** A tracking number as an email might write it, spaces and all. */
  number: string;
  /** Its tracking page, by the owner's country; "*" for everywhere else (or everywhere). */
  links: Record<string, string>;
  /** Names emails use for it, besides its own: "Hermes". */
  alsoNamed?: string[];
}

export function carrierContract(manifest: SourceManifest, f: CarrierContractFixtures): void {
  const [carrier] = carriersIn([manifest]);

  test(`${manifest.id}: a carrier with no account, in its countries`, () => {
    assert.ok(carrier, "capabilities.parcels.carrier");
    assert.deepEqual(parcelsCapabilityProblems(manifest.capabilities.parcels), []);
    assert.equal(manifest.account, false);
    assert.deepEqual(manifest.hosts, [], "Athena never contacts a carrier");
    assert.ok(manifest.regions === "*" || (manifest.regions.length > 0 && manifest.regions.every((r) => /^[A-Z]{2}$/.test(r))));
  });

  test(`${manifest.id}: its names find it`, () => {
    for (const name of [carrier.name, ...(f.alsoNamed ?? [])]) assert.ok(carrier.aliases.test(carrierKey(name)), name);
  });

  test(`${manifest.id}: its page for a number`, () => {
    const n = cleanTrackingNumber(f.number);
    if (carrier.shape) assert.match(n, carrier.shape, "the sample number has its shape");
    for (const [country, url] of Object.entries(f.links)) {
      const got = carrier.link(n, country === "*" ? null : country);
      assert.equal(got, url, country);
      assert.equal(new URL(got).protocol, "https:");
      assert.ok(got.includes(encodeURIComponent(n)), "the whole number");
    }
  });
}
