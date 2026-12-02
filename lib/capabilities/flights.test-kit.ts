/**
 * The flights contract kit: what every flights source's test runs, on made-up fixtures. It checks the manifest's
 * `has`, reads each booking through the implementation with an `ask` that refuses any host the manifest doesn't list,
 * checks the answer against what the source says it has (no gate from a source without gates), and checks a refused
 * request is no answer rather than an error.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { storageKeyOf, type SourceManifest } from "../sources/types";
import type { BookingLike } from "../trip-text";
import { flightsCapabilityProblems, readFlightStatus, type FlightAsk, type FlightsCapability, type FlightsImplementation, type FlightStatus } from "./flights";

type Manifest = Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities">;
export type FlightAnswer = (url: URL) => unknown | null;

function fixtureAsk(hosts: readonly string[], answer: FlightAnswer): { ask: FlightAsk; strangers: string[]; keys: string[] } {
  const strangers: string[] = [];
  const keys: string[] = [];
  const ask: FlightAsk = async (url, o) => {
    const u = new URL(url);
    keys.push(o.cacheKey);
    if (!hosts.includes(u.hostname)) {
      strangers.push(u.hostname);
      return null;
    }
    return answer(u);
  };
  return { ask, strangers, keys };
}

export interface FlightsContractFixtures {
  manifest: Manifest;
  implementation: FlightsImplementation;
  answer: FlightAnswer;
  cases: Array<{ booking: BookingLike & { details?: string }; now: Date; expect: Omit<FlightStatus, "provider" | "checked_at"> | null }>;
  key?: string | null;
}

export function flightsContract(name: string, f: FlightsContractFixtures): void {
  const cap = f.manifest.capabilities.flights as FlightsCapability | undefined;
  const source = storageKeyOf(f.manifest.id);
  const key = f.key === undefined ? null : f.key;

  test(`${name}: flights in the manifest says what it has, and a connection provides it`, () => {
    assert.deepEqual(flightsCapabilityProblems(cap), []);
    assert.ok(f.manifest.connections.some((c) => (c.provides as string[]).includes("flights")));
  });

  test(`${name}: each booking reads as a FlightStatus from its own hosts, within what it says it has`, async () => {
    for (const c of f.cases) {
      const { ask, strangers, keys } = fixtureAsk(f.manifest.hosts, f.answer);
      const got = await f.implementation.status(c.booking, { key, now: c.now, ask });
      assert.deepEqual(strangers, []);
      assert.ok(keys.every((k) => k.length > 0), "every request has a cache key");
      assert.deepEqual(got, c.expect === null ? null : { ...c.expect, provider: source, checked_at: c.now.toISOString() }, `${c.booking.title} at ${c.now.toISOString()}`);
      if (got) assert.deepEqual(readFlightStatus(got, cap!.has), got, "fits the contract and the manifest's has");
    }
  });

  test(`${name}: a refused request is no status, never an error`, async () => {
    for (const c of f.cases) assert.equal(await f.implementation.status(c.booking, { key, now: c.now, ask: fixtureAsk(f.manifest.hosts, () => null).ask }), null);
  });
}
