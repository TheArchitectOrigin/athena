/**
 * The exchange rates contract kit: what every fx source's test runs (sources/<id>/<id>.test.ts), on made-up answers.
 * It checks only the source's hosts are asked, that rates come back as cleanRates (./fx.ts) would keep them, and that a
 * failed request is null, never an error.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import { cleanRates, type Rates } from "./fx";
import type { FxImplementation } from "./fx.server";
import { kitFetch, kitSettings, type KitAnswer } from "./geocode.test-kit";

export function fxContract(name: string, f: { manifest: SourceManifest; implementation: FxImplementation; answer: KitAnswer; expect: Rates }): void {
  const s = kitSettings(f.manifest.id);

  test(`${name}: today's rates against the dollar, from its own hosts`, async () => {
    const k = kitFetch(f.manifest.hosts, f.answer);
    const rates = await f.implementation.rates(s, { fetch: k.f });
    assert.deepEqual(k.strangers, []);
    assert.deepEqual(rates, f.expect);
    assert.deepEqual(cleanRates(rates), rates, "only three-letter codes, positive, the dollar at 1");
  });

  test(`${name}: a failed request is null, never an error`, async () => {
    assert.equal(await f.implementation.rates(s, { fetch: kitFetch(f.manifest.hosts, () => null).f }), null);
    assert.equal(await f.implementation.rates(s, { fetch: kitFetch(f.manifest.hosts, () => ({ unexpected: true })).f }), null);
  });
}
