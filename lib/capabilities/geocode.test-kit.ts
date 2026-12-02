/**
 * The place search contract kit: what every geocode source's test runs (sources/<id>/<id>.test.ts), on made-up
 * answers. It checks only the source's hosts are asked and only the words typed (or the spot) are sent; that hits are
 * real places with a label; that a source that names spots says so and does; and that a failed request is
 * GeocodeBusy, which callers don't cache, never an empty answer they would.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import { GeocodeBusy, isGeoHit, type GeoHit, type SpotFound } from "./geocode";
import type { GeocodeImplementation } from "./geocode.server";

export interface GeocodeContractFixtures {
  manifest: SourceManifest;
  implementation: GeocodeImplementation;
  answer: KitAnswer;
  /** A made-up query and the first hit it should give. */
  search: { query: string; expect: GeoHit };
  /** For a source that names spots: a spot and what it should say. */
  reverse?: { lat: number; lng: number; expect: SpotFound };
}

export function geocodeContract(name: string, f: GeocodeContractFixtures): void {
  const s = kitSettings(f.manifest.id);
  const meta = (f.manifest.capabilities as { geocode?: { reverse?: true } }).geocode;

  test(`${name}: finds a place by name, asking only its own hosts and sending only the words`, async () => {
    const k = kitFetch(f.manifest.hosts, f.answer);
    const hits = await f.implementation.search(s, f.search.query, { fetch: k.f, limit: 1 });
    assert.deepEqual(k.strangers, []);
    assert.ok(hits.length >= 1 && hits.every(isGeoHit));
    assert.deepEqual(hits[0], f.search.expect);
    for (const u of k.urls) {
      const sent = [...u.searchParams.values()].join(" ");
      for (const word of f.search.query.split(/\s+/)) assert.ok(sent.includes(word), `the query's "${word}" is sent`);
      assert.doesNotMatch(sent, /@|athena\.example\.com/, "nothing about the owner");
    }
  });

  test(`${name}: a failed request is GeocodeBusy, not "nowhere"`, async () => {
    await assert.rejects(f.implementation.search(s, f.search.query, { fetch: kitFetch(f.manifest.hosts, () => null).f }), GeocodeBusy);
  });

  test(`${name}: names a spot only if its manifest says it can`, async () => {
    assert.equal(!!f.implementation.reverse, !!meta?.reverse, "capabilities.geocode.reverse matches the implementation");
    assert.equal(!!f.reverse, !!f.implementation.reverse, "a fixture for reverse, when it has one");
    if (!f.reverse || !f.implementation.reverse) return;
    const k = kitFetch(f.manifest.hosts, f.answer);
    assert.deepEqual(await f.implementation.reverse(s, f.reverse.lat, f.reverse.lng, { fetch: k.f }), f.reverse.expect);
    assert.deepEqual(k.strangers, []);
    await assert.rejects(f.implementation.reverse(s, f.reverse.lat, f.reverse.lng, { fetch: kitFetch(f.manifest.hosts, () => null).f }), GeocodeBusy);
  });
}

// ---------- shared with the other service kits (maps, fx, search) ----------

/**
 * A fetch for contract kits: answers from a fixture for the source's own hosts, refuses any other host and records
 * it. `null` from the fixture answers 503.
 */
export type KitAnswer = (url: URL) => unknown | null;

export function kitFetch(hosts: readonly string[], answer: KitAnswer): { f: typeof fetch; strangers: string[]; urls: URL[]; agents: string[] } {
  const strangers: string[] = [];
  const urls: URL[] = [];
  const agents: string[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    urls.push(u);
    agents.push(new Headers(init?.headers).get("user-agent") ?? "");
    if (!hosts.includes(u.hostname)) {
      strangers.push(u.hostname);
      return new Response("", { status: 403 });
    }
    const body = answer(u);
    return body === null ? new Response("", { status: 503 }) : new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { f, strangers, urls, agents };
}

/** Settings as a source's server half gets them, for a kit. */
export const kitSettings = (id: string, values: Record<string, string | number | boolean | undefined> = {}) => ({ id, values, state: {}, note: async () => undefined });
