/**
 * The map tiles contract kit: what every tile source's test runs (sources/<id>/<id>.test.ts). It checks the source
 * names its host, styles and credit; that a tile's address is on its own host over https and carries only the tile
 * numbers and the key, never a place; and that without a key there's no address at all.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import type { MapTilesImplementation } from "./maps.server";
import { kitSettings } from "./geocode.test-kit";

export function mapTilesContract(name: string, f: { manifest: SourceManifest; implementation: MapTilesImplementation; key?: string }): void {
  const impl = f.implementation;
  const key = f.key ?? "Example-Key_123";

  test(`${name}: its host, light and dark styles and credit, as the manifest says`, () => {
    assert.ok(f.manifest.connections.some((c) => (c.provides as readonly string[]).includes("map.tiles")), "a connection provides map.tiles");
    assert.ok(f.manifest.hosts.includes(impl.host), "its tile host is in the manifest's hosts");
    assert.ok(impl.styles.light && impl.styles.dark && impl.styles.light !== impl.styles.dark, "a light and a dark style");
    assert.match(impl.attribution, /©/, "a credit to draw");
  });

  test(`${name}: a tile's address has the tile numbers and the key, on its own host, and nothing else`, () => {
    for (const theme of ["light", "dark"] as const) {
      const raw = impl.tile(kitSettings(f.manifest.id, { api_key: key }), impl.styles[theme], 15, 16_370, 10_896);
      assert.ok(raw, "an address with a key");
      const u = new URL(raw!);
      assert.equal(u.protocol, "https:");
      assert.equal(u.hostname, impl.host);
      assert.match(u.pathname, /\/15\/16370\/10896(@2x)?\.png$/, "z, x and y");
      assert.ok(u.pathname.includes(impl.styles[theme]), "its style");
      assert.deepEqual([...u.searchParams.values()], [key], "the key, and no other parameter");
    }
    assert.equal(impl.tile(kitSettings(f.manifest.id, {}), impl.styles.light, 1, 0, 0), null, "no key, no address");
  });
}
