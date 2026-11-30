// The colours of the owner's tags, the same on every device: GET/PUT /api/settings through the real /api function,
// kept sealed in Postgres (tag names are encrypted at rest, so their colours are too).
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/tag-colours.db.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readTagColours, tagKey } from "./tag-colours";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.ANTHROPIC_API_KEY ??= "test";
  process.env.MCP_BEARER_TOKEN = "master-token-for-tests";
  (globalThis as { Netlify?: unknown }).Netlify = { env: { get: (k: string) => process.env[k] } };
}

test("tags are keyed in lower case with their parts trimmed", () => {
  assert.equal(tagKey("#AI / OpenAI "), "ai/openai");
  assert.equal(tagKey(" / "), "");
});

test("readTagColours: known colours on real tags, keyed as tags are; anything else is left out", () => {
  assert.deepEqual(readTagColours({ Work: "blue", "ai/OpenAI": "violet", odd: "tartan", "": "red", [`${"x".repeat(101)}`]: "red" }), { work: "blue", "ai/openai": "violet" });
  assert.deepEqual(readTagColours(["blue"]), {});
  assert.deepEqual(readTagColours(null), {});
});

test("tag colours: set on one device, read on another, sealed in the database", { skip: !url && "set ATHENA_TEST_DB_URL" }, async () => {
  const api = (await import("../netlify/functions/api")).default;
  const { qRaw } = await import("./db");
  await qRaw(`DELETE FROM settings WHERE key = 'tag_colours'`);
  const call = async (method: string, body?: unknown) => {
    const res = await api(new Request("https://athena.test/api/settings", { method, headers: { "Content-Type": "application/json", Authorization: "Bearer master-token-for-tests" }, body: body === undefined ? undefined : JSON.stringify(body) }), {} as never);
    return { status: res.status, json: await res.json() };
  };
  // Nothing yet: no colours.
  let r = await call("GET");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.tag_colours, {});
  r = await call("PUT", { tag_colours: { Work: "blue", "ai/openai": "violet" } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { tag_colours: { work: "blue", "ai/openai": "violet" } });
  r = await call("GET");
  assert.deepEqual(r.json.tag_colours, { work: "blue", "ai/openai": "violet" });
  // The tag names aren't readable in the row.
  const [row] = await qRaw<{ value: { sealed: string } }>(`SELECT value FROM settings WHERE key = 'tag_colours'`);
  assert.match(row.value.sealed, /^enc:v1:/);
  assert.ok(!JSON.stringify(row.value).includes("work"));
  // An unknown colour is refused, and what was kept stays.
  r = await call("PUT", { tag_colours: { work: "tartan" } });
  assert.equal(r.status, 400);
  r = await call("GET");
  assert.deepEqual(r.json.tag_colours, { work: "blue", "ai/openai": "violet" });
  await qRaw(`DELETE FROM settings WHERE key = 'tag_colours'`);
});
