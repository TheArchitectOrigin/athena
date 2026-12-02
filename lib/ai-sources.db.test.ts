// AI sources on real Postgres with every migration: a made-up maker declared only in a test (Kestrel,
// lib/capabilities/ai.test-kit.ts) is offered on AI models, asks for the owner's agreement, can be chosen, and does a
// background job, with no change to core; and a maker's own key, saved on its page, takes its models off the gateway.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/ai-sources.db.test.ts
// Skipped without ATHENA_TEST_DB_URL. Empties the ai_models row and the AI sources' settings rows first.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "33".repeat(32);
  (globalThis as { Netlify?: unknown }).Netlify ??= { env: { get: (k: string) => process.env[k] } };
}
const skip = !url && "set ATHENA_TEST_DB_URL";

const KESTREL = { provider: "kestrel-ai", model: "kestrel-1" };
let remove: () => void = () => undefined;

before(async () => {
  if (!url) return;
  const { addKestrel } = await import("./capabilities/ai.test-kit");
  remove = addKestrel();
});
beforeEach(async () => {
  if (!url) return;
  const { qRaw } = await import("./db");
  await qRaw(`DELETE FROM settings WHERE key = 'ai_models' OR key LIKE 'source:%'`);
  const { forgetGatewayList, SNAPSHOT } = await import("../sources/netlify-ai/models");
  forgetGatewayList({ ...SNAPSHOT, fetched_at: new Date().toISOString() });
});
after(async () => {
  if (!url) return;
  remove();
  const { qRaw } = await import("./db");
  await qRaw(`DELETE FROM settings WHERE key = 'ai_models' OR key LIKE 'source:%'`);
});

async function call(method: string, path: string, body?: unknown) {
  const { handleModelsRoutes } = await import("../netlify/lib/models-routes");
  const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
  const u = new URL(`https://x/api${path}`);
  const req = new Request(u, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const r = await handleModelsRoutes(req, u.pathname.split("/").filter(Boolean).slice(1), async () => (body as Record<string, unknown>) ?? null, json);
  return { status: r!.status, body: (await r!.json()) as Record<string, any> };
}

test("a maker declared only in a test: offered, agreed to, chosen, and it does a background job", { skip }, async () => {
  const got = await call("GET", "/models");
  assert.ok(got.body.catalogue.some((m: { ref: typeof KESTREL; name: string }) => m.ref.provider === "kestrel-ai" && m.name === "Kestrel 1"), "Kestrel 1 is on AI models");
  assert.equal(got.body.configured["kestrel-ai"], true);

  // Its agreement first, as for any maker that asks for one.
  const refused = await call("PATCH", "/models", { everyday: KESTREL });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.provider, "kestrel-ai");
  assert.equal((await call("POST", "/models/consent", { provider: "kestrel-ai" })).status, 200);
  const chosen = await call("PATCH", "/models", { everyday: KESTREL });
  assert.equal(chosen.status, 200);
  assert.deepEqual(chosen.body.effective.everyday.ref, KESTREL);
  assert.deepEqual(chosen.body.effective.jobs.file_summary.ref, KESTREL, "an everyday job follows its tier");

  const { answering } = await import("./capabilities/ai.test-kit");
  const { jobMessage } = await import("./models");
  const api = answering("A two-page lease, signed in March.");
  try {
    const reply = await jobMessage("file_summary", undefined, { max_tokens: 300, messages: [{ role: "user", content: "Summarise this file." }] }, Date.now() + 30_000);
    assert.equal(reply.content[0].type === "text" && reply.content[0].text, "A two-page lease, signed in March.");
    assert.equal(api.seen.length, 1);
    assert.equal(api.seen[0].body.model, "kestrel-1");
  } finally {
    api.restore();
  }

  // Taking the agreement back puts the choice back to the default.
  const back = await call("DELETE", "/models/consent/kestrel-ai");
  assert.equal(back.body.effective.everyday.from, "default");
});

test("a maker's own key, saved on its page, takes its models off the gateway; removing it puts them back", { skip }, async () => {
  const { aiStanding, routeIn } = await import("./capabilities/ai.server");
  const saved = { key: process.env.OPENAI_API_KEY, base: process.env.OPENAI_BASE_URL };
  process.env.OPENAI_API_KEY = "gateway-key";
  process.env.OPENAI_BASE_URL = "https://gateway.example.com/openai";
  const ref = { provider: "openai", model: "gpt-5.5" };
  try {
    assert.deepEqual(routeIn(await aiStanding(), ref), { via: "netlify-ai", endpoint: { base: "https://gateway.example.com/openai", key: "gateway-key" } });
    // As its page saves it: sealed in its settings row (the key check against OpenAI is the page's, not this test's).
    const { qRaw } = await import("./db");
    const { seal } = await import("./secret-box");
    const { settingsRow, settingsSecretContext } = await import("./source-settings");
    await qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)`, [settingsRow("openai"), JSON.stringify({ secrets: { api_key: seal("sk-own-key", settingsSecretContext("openai", "api_key")) } })]);
    assert.deepEqual(routeIn(await aiStanding(), ref), { via: "openai", endpoint: { base: "https://api.openai.com/v1", key: "sk-own-key" } });
    // Its own key also lists its models, before any gateway does.
    const got = await call("GET", "/models");
    assert.equal(got.body.configured.openai, true);
    await qRaw(`DELETE FROM settings WHERE key = $1`, [settingsRow("openai")]);
    assert.equal(routeIn(await aiStanding(), ref)?.via, "netlify-ai");
  } finally {
    if (saved.key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = saved.key;
    if (saved.base === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = saved.base;
  }
});
