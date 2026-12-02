/**
 * The web search contract kit: what every search.web source's test runs (sources/<id>/<id>.test.ts). A built-in
 * source says so in its manifest and its server half alike. One with its own API sends only the query, to its own
 * hosts, and gives results Ask can cite.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import { isWebResult } from "./search";
import type { WebSearchImplementation } from "./search.server";
import { kitFetch, kitSettings, type KitAnswer } from "./geocode.test-kit";

export function webSearchContract(name: string, f: { manifest: SourceManifest; implementation: WebSearchImplementation; answer?: KitAnswer; query?: string; settings?: Record<string, string> }): void {
  const meta = (f.manifest.capabilities as { "search.web"?: { builtin?: true } })["search.web"];

  test(`${name}: built in, or searches with its own API`, async () => {
    const builtin = "builtin" in f.implementation;
    assert.equal(builtin, !!meta?.builtin, "capabilities.search.web.builtin matches the implementation");
    if ("builtin" in f.implementation) return;
    assert.ok(f.answer && f.query, "a fixture answer and query");
    const k = kitFetch(f.manifest.hosts, f.answer!);
    const results = await f.implementation.search(kitSettings(f.manifest.id, f.settings), f.query!, { fetch: k.f, limit: 5 });
    assert.deepEqual(k.strangers, []);
    assert.ok(results.length && results.every(isWebResult));
    for (const u of k.urls) assert.ok([...u.searchParams.values()].some((v) => v.includes(f.query!)), "the query is sent");
  });
}
