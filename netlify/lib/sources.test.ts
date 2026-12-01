// Each source's connections route as its manifest says: a direct connection reaches the adapter its server module
// names, and an MCP connection reaches no adapter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { directFor } from "./connectors/direct";

test("direct connections reach their source's adapter; MCP ones reach none", () => {
  for (const m of SOURCE_MANIFESTS) {
    const server = SOURCE_SERVERS.find((s) => s.id === m.id);
    for (const c of m.connections) {
      const account = { provider: m.id, auth_type: c.auth, oauth: c.oauthRoute ? { google_route: c.oauthRoute } : {} };
      const a = directFor(account);
      if (c.via === "direct") {
        assert.ok(server?.adapter, `${m.id}: a direct connection needs sources/${m.id}/server.ts with an adapter`);
        assert.equal(a, server!.adapter, `${m.id}/${c.id}: reaches its own adapter`);
      } else if (c.via === "import" && server?.adapter) assert.equal(a, server.adapter, `${m.id}/${c.id}: an import account reaches its own adapter`);
      else assert.equal(a, undefined, `${m.id}/${c.id}: ${c.via} reaches no adapter`);
    }
  }
  for (const s of SOURCE_SERVERS) assert.ok(SOURCE_MANIFESTS.some((m) => m.id === s.id), `${s.id}: server module without a manifest`);
});
