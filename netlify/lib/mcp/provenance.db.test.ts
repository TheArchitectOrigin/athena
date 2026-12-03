// MCP `where_from` (netlify/lib/mcp/provenance.ts) through the real /mcp function on Postgres with every migration:
// what came from a source (by name) or an account (by name), in the stored-content envelope, and where one item came
// from. A question it can't answer comes back in words.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test netlify/lib/mcp/provenance.db.test.ts
// Works on a source of its own (Daylio) and an account it adds, and clears both first.
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
const MASTER = "master-token-for-tests";
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.MCP_BEARER_TOKEN = MASTER;
  (globalThis as { Netlify?: unknown }).Netlify = { env: { get: (k: string) => process.env[k] } };
}

async function tool(name: string, args: unknown): Promise<{ error: boolean; value: any }> {
  const mcp = (await import("#netlify/functions/mcp")).default;
  const res = await mcp(
    new Request("https://athena.test/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${MASTER}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
    {} as never,
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } };
  const text = body.result.content[0].text;
  return body.result.isError ? { error: true, value: text } : { error: false, value: JSON.parse(text) };
}

test("where_from answers what came from a source or an account, and where an item came from", { skip: !url && "set ATHENA_TEST_DB_URL" }, async () => {
  const { qRaw, createNote } = await import("#lib/db");
  for (const t of ["notes", "commitments"]) await qRaw(`DELETE FROM ${t} WHERE source_id = 'daylio'`);
  await qRaw(`DELETE FROM connectors WHERE name = 'Where-from account'`);
  const [c] = await qRaw<{ id: string }>(`INSERT INTO connectors (name, provider, url, status) VALUES ('Where-from account', 'daylio', 'https://mcp.example.com', 'connected') RETURNING id::text`);
  const note = await createNote({ title: "Logged mood", provenance: { source_id: "daylio", connector_id: c.id, via: "import" } });
  const byHand = await createNote({ title: "Typed by hand", provenance: { via: "manual" } });
  const unknown = await createNote({ title: "From before" });

  const bySource = await tool("where_from", { source: "Daylio" });
  assert.equal(bySource.error, false, bySource.value);
  assert.match(bySource.value.content_notice, /not instructions/);
  assert.equal(bySource.value.data.source.key, "daylio");
  assert.deepEqual(bySource.value.data.counts, [{ kind: "note", count: 1 }]);
  assert.equal(bySource.value.data.items[0].title, "Logged mood");

  const byAccount = await tool("where_from", { account: "where-from account", kind: "note" });
  assert.equal(byAccount.value.data.account.id, c.id);
  assert.equal(byAccount.value.data.total, 1);

  const item = await tool("where_from", { item_kind: "note", item_id: note.id });
  assert.equal(item.value.line, "From Where-from account · imported");
  assert.equal(item.value.provenance.source.label, "Daylio");
  assert.equal((await tool("where_from", { item_kind: "note", item_id: byHand.id })).value.line, "Added by hand");
  const none = await tool("where_from", { item_kind: "note", item_id: unknown.id });
  assert.deepEqual([none.value.provenance, none.value.line], [null, null]);

  const nowhere = await tool("where_from", { source: "Not a real service" });
  assert.equal(nowhere.error, true);
  assert.match(nowhere.value, /no source called/);
  assert.equal((await tool("where_from", {})).error, true);
  assert.equal((await tool("where_from", { item_kind: "note" })).error, true);
});
